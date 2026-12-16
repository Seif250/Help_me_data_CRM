/** SalesSnap — ZIWO Call Audio Capture Hook (MAIN world): mixes local + remote WebRTC audio for Call AI summary */
(() => {
  "use strict";

  let recEnabled = false;
  const activePeerControllers = new Set();

  // Gently enable browser acoustic echo cancellation & noise suppression when ZIWO opens the mic
  try {
    const md = navigator.mediaDevices;
    if (md && typeof md.getUserMedia === "function" && !md.getUserMedia.__salesSnapGumWrapped) {
      const origGum = md.getUserMedia.bind(md);
      const wrappedGum = function (constraints) {
        try {
          if (constraints && constraints.audio) {
            const audioCfg =
              constraints.audio === true
                ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
                : typeof constraints.audio === "object"
                  ? {
                      ...constraints.audio,
                      echoCancellation: constraints.audio.echoCancellation === undefined ? true : constraints.audio.echoCancellation,
                      noiseSuppression: constraints.audio.noiseSuppression === undefined ? true : constraints.audio.noiseSuppression,
                      autoGainControl: constraints.audio.autoGainControl === undefined ? true : constraints.audio.autoGainControl
                    }
                  : constraints.audio;
            const upgraded = { ...constraints, audio: audioCfg };
            return Promise.resolve(origGum(upgraded)).catch((err) => {
              if (err && (err.name === "OverconstrainedError" || err.name === "TypeError")) {
                return origGum(constraints);
              }
              throw err;
            });
          }
        } catch {}
        return origGum(constraints);
      };
      wrappedGum.__salesSnapGumWrapped = true;
      md.getUserMedia = wrappedGum;
    }
  } catch {}

  const pickSupportedAudioMime = () => {
    if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
      return "";
    }
    const candidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/ogg;codecs=opus"
    ];
    for (const mime of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      } catch {}
    }
    return "";
  };

  const NativeRTCPeerConnection = window.RTCPeerConnection || window.webkitRTCPeerConnection;
  if (NativeRTCPeerConnection && !NativeRTCPeerConnection.__salesSnapWrapped) {
    const WrappedRTCPeerConnection = function (...args) {
      const pc = new NativeRTCPeerConnection(...args);
      const origCreateOffer = pc.createOffer.bind(pc);
      const origCreateAnswer = typeof pc.createAnswer === "function" ? pc.createAnswer.bind(pc) : null;
      const origSetRemoteDescription = typeof pc.setRemoteDescription === "function" ? pc.setRemoteDescription.bind(pc) : null;
      const origAddTrack = typeof pc.addTrack === "function" ? pc.addTrack.bind(pc) : null;
      const origAddStream = typeof pc.addStream === "function" ? pc.addStream.bind(pc) : null;
      const origAddTransceiver = typeof pc.addTransceiver === "function" ? pc.addTransceiver.bind(pc) : null;
      const origClose = typeof pc.close === "function" ? pc.close.bind(pc) : null;

      const attachedTrackIds = new Set();
      const wrappedSenders = new WeakSet();
      let audioCtx = null;
      let dest = null;
      let mixBus = null;
      let compressor = null;
      let localGain = null;
      let remoteGain = null;
      let localAnalyser = null;
      let remoteAnalyser = null;
      let mixAnalyser = null;
      let recorder = null;
      let chunks = [];
      let startedAt = 0;
      let stopped = false;
      let isConnected = false;
      let remoteAudioFlowing = false;
      let callDirection = "";
      let disconnectTimer = null;
      let maxTimer = null;
      let hasRemoteAudio = false;
      let hasLocalAudio = false;
      let gateTimer = null;
      let localNoiseFloor = 0.015;
      let remoteNoiseFloor = 0.012;
      let localGateOpenUntil = 0;
      let remoteActiveUntil = 0;
      let gateTickCount = 0;
      let vadSamples = 0;
      let speechSamples = 0;

      const clearTimers = () => {
        if (disconnectTimer) {
          clearTimeout(disconnectTimer);
          disconnectTimer = null;
        }
        if (maxTimer) {
          clearTimeout(maxTimer);
          maxTimer = null;
        }
        if (gateTimer) {
          clearInterval(gateTimer);
          gateTimer = null;
        }
      };

      const closeAudioCtx = () => {
        localGain = null;
        remoteGain = null;
        localAnalyser = null;
        remoteAnalyser = null;
        mixAnalyser = null;
        mixBus = null;
        compressor = null;
        if (audioCtx) {
          try {
            audioCtx.close().catch(() => {});
          } catch {}
          audioCtx = null;
          dest = null;
        }
      };

      const postRecEvent = (payload) => {
        try {
          window.postMessage({ source: "salessnap-ziwo-rec", ...payload }, window.location.origin);
        } catch {}
      };

      const tryResumeAudioCtx = () => {
        if (audioCtx && audioCtx.state === "suspended") {
          audioCtx.resume().catch(() => {});
        }
      };

      let discardOnStop = false;
      let wasAudioSuspended = false;

      const readRms = (an, buf) => {
        if (!an || !buf) return 0;
        try {
          an.getByteTimeDomainData(buf);
          let sumSq = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = (buf[i] - 128) / 128;
            sumSq += v * v;
          }
          return Math.sqrt(sumSq / buf.length);
        } catch {
          return 0;
        }
      };

      const ensureAudioGraph = () => {
        if (audioCtx && dest) return true;
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return false;
        audioCtx = new Ctx();
        dest = audioCtx.createMediaStreamDestination();
        mixBus = audioCtx.createGain();
        compressor = audioCtx.createDynamicsCompressor();
        compressor.threshold.value = -24;
        compressor.knee.value = 12;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.15;
        mixAnalyser = audioCtx.createAnalyser();
        mixAnalyser.fftSize = 256;

        // Recording-only mix bus (never connected to speakers)
        mixBus.connect(compressor);
        compressor.connect(dest);
        compressor.connect(mixAnalyser);

        localGain = audioCtx.createGain();
        localGain.gain.value = 0.85;
        localAnalyser = audioCtx.createAnalyser();
        localAnalyser.fftSize = 256;
        localGain.connect(mixBus);

        remoteGain = audioCtx.createGain();
        remoteGain.gain.value = 1.15;
        remoteAnalyser = audioCtx.createAnalyser();
        remoteAnalyser.fftSize = 256;
        remoteGain.connect(mixBus);
        return true;
      };

      const createSpeechChain = (side) => {
        const hp = audioCtx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 120;
        hp.Q.value = 0.7;

        const lp = audioCtx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 6500;
        lp.Q.value = 0.7;

        const presence = audioCtx.createBiquadFilter();
        presence.type = "peaking";
        presence.frequency.value = 2200;
        presence.Q.value = 1.0;
        presence.gain.value = side === "local" ? 2.0 : 1.5;

        hp.connect(lp);
        lp.connect(presence);
        return { input: hp, output: presence };
      };

      const maybeStartRecording = () => {
        if (!recEnabled || stopped || recorder || !dest || !hasRemoteAudio) return;
        if (!isConnected && !remoteAudioFlowing) return;
        if (typeof MediaRecorder === "undefined") return;
        if (audioCtx && audioCtx.state === "suspended") {
          audioCtx.resume().catch(() => {});
        }
        try {
          const mimeType = pickSupportedAudioMime();
          const opts = { audioBitsPerSecond: 32000 };
          if (mimeType) opts.mimeType = mimeType;
          const mr = new MediaRecorder(dest.stream, opts);
          const actualMime = mr.mimeType || mimeType || "audio/webm";
          chunks = [];
          startedAt = Date.now();
          localNoiseFloor = 0.015;
          remoteNoiseFloor = 0.012;
          localGateOpenUntil = 0;
          remoteActiveUntil = 0;
          gateTickCount = 0;
          vadSamples = 0;
          speechSamples = 0;

          if (gateTimer) {
            clearInterval(gateTimer);
            gateTimer = null;
          }
          if (audioCtx && localAnalyser && remoteAnalyser && mixAnalyser) {
            const localBuf = new Uint8Array(localAnalyser.fftSize);
            const remoteBuf = new Uint8Array(remoteAnalyser.fftSize);
            const mixBuf = new Uint8Array(mixAnalyser.fftSize);
            gateTimer = setInterval(() => {
              if (!audioCtx || audioCtx.state !== "running") return;
              const localRms = hasLocalAudio ? readRms(localAnalyser, localBuf) : 0;
              const remoteRms = hasRemoteAudio ? readRms(remoteAnalyser, remoteBuf) : 0;
              const now = Date.now();

              if (hasRemoteAudio) {
                if (remoteRms < remoteNoiseFloor) {
                  remoteNoiseFloor = remoteNoiseFloor * 0.85 + remoteRms * 0.15;
                } else if (remoteRms < remoteNoiseFloor * 1.9) {
                  remoteNoiseFloor = remoteNoiseFloor * 0.985 + remoteRms * 0.015;
                }
                if (remoteNoiseFloor < 0.006) remoteNoiseFloor = 0.006;
                if (remoteNoiseFloor > 0.05) remoteNoiseFloor = 0.05;
              }
              if (remoteRms > Math.max(0.028, remoteNoiseFloor * 2.2)) {
                remoteActiveUntil = now + 450;
              }
              if (hasLocalAudio) {
                if (localRms < localNoiseFloor) {
                  localNoiseFloor = localNoiseFloor * 0.85 + localRms * 0.15;
                } else if (localRms < localNoiseFloor * 1.9) {
                  localNoiseFloor = localNoiseFloor * 0.985 + localRms * 0.015;
                }
                if (localNoiseFloor < 0.006) localNoiseFloor = 0.006;
                if (localNoiseFloor > 0.075) localNoiseFloor = 0.075;
              }

              const remoteTalking = now < remoteActiveUntil;
              const openThresh = remoteTalking
                ? Math.max(0.022, localNoiseFloor * 2.0)
                : Math.max(0.014, localNoiseFloor * 1.65);
              if (localRms > openThresh) {
                localGateOpenUntil = now + 550;
              }
              const localOpen = now < localGateOpenUntil;

              if (localGain) {
                const targetLocal = localOpen ? 1.0 : (remoteTalking ? 0.15 : 0.22);
                const tcLocal = localOpen ? 0.008 : 0.15;
                localGain.gain.setTargetAtTime(targetLocal, audioCtx.currentTime, tcLocal);
              }
              if (remoteGain) {
                const targetRemote = (remoteRms > Math.max(0.01, remoteNoiseFloor * 1.4) || remoteTalking) ? 1.15 : 0.65;
                remoteGain.gain.setTargetAtTime(targetRemote, audioCtx.currentTime, 0.1);
              }

              gateTickCount++;
              if (gateTickCount % 7 === 0) {
                const mixRms = readRms(mixAnalyser, mixBuf);
                vadSamples++;
                if (mixRms > 0.015 || localOpen || remoteTalking) {
                  speechSamples++;
                }
              }
            }, 60);
          }

          mr.ondataavailable = (ev) => {
            if (ev && ev.data && ev.data.size > 0) {
              chunks.push(ev.data);
            }
          };

          mr.onstop = () => {
            clearTimers();
            const ctxWasSuspended = wasAudioSuspended || (audioCtx && audioCtx.state === "suspended");
            closeAudioCtx();
            const endedAt = Date.now();
            const durationSec = Math.max(0, Math.round((endedAt - startedAt) / 1000));
            const blob = new Blob(chunks, { type: actualMime });
            chunks = [];
            if (discardOnStop) {
              discardOnStop = false;
              postRecEvent({ action: "RECORDING_SKIPPED", reason: "Call AI turned OFF" });
              return;
            }
            const speechSec = speechSamples * 0.42;
            if (durationSec >= 6 && blob.size < 3000 && ctxWasSuspended) {
              postRecEvent({ action: "RECORDING_SKIPPED", reason: "Audio blocked by browser autoplay (click ZIWO tab once)" });
              return;
            }
            if (durationSec < 6 || blob.size < 3000) {
              postRecEvent({ action: "RECORDING_SKIPPED", reason: "Call too short (<6s)" });
              return;
            }
            if (vadSamples >= 8 && speechSec < 1.6) {
              postRecEvent({ action: "RECORDING_SKIPPED", reason: "No clear speech detected (silence)" });
              return;
            }
            try {
              const reader = new FileReader();
              reader.onloadend = () => {
                const res = String(reader.result || "");
                const commaIdx = res.indexOf(",");
                const audioBase64 = commaIdx >= 0 ? res.slice(commaIdx + 1) : res;
                if (!audioBase64) {
                  postRecEvent({ action: "RECORDING_SKIPPED", reason: "Empty recording" });
                  return;
                }
                postRecEvent({
                  action: "CALL_RECORDED",
                  audioBase64,
                  mimeType: actualMime,
                  durationSec,
                  startedAt,
                  endedAt,
                  direction: callDirection
                });
              };
              reader.readAsDataURL(blob);
            } catch {
              postRecEvent({ action: "RECORDING_SKIPPED", reason: "Failed to read audio" });
            }
          };

          wasAudioSuspended = Boolean(audioCtx && audioCtx.state === "suspended");
          mr.start(1000);
          recorder = mr;
          postRecEvent({ action: "RECORDING_STARTED", startedAt, direction: callDirection });
          maxTimer = setTimeout(() => {
            finalizeRecording();
          }, 25 * 60 * 1000);
        } catch {
          clearTimers();
          closeAudioCtx();
        }
      };

      const attachAudioTrack = (track, side) => {
        if (!recEnabled || stopped) return;
        if (!track || track.kind !== "audio" || track.readyState === "ended") return;
        const tid = track.id || `${side}-${attachedTrackIds.size}`;
        if (attachedTrackIds.has(tid)) return;

        try {
          if (!ensureAudioGraph()) return;
          tryResumeAudioCtx();
          const srcStream = new MediaStream([track]);
          const srcNode = audioCtx.createMediaStreamSource(srcStream);
          attachedTrackIds.add(tid);
          const chain = createSpeechChain(side);
          // Connect ONLY to recording DSP graph (never speakers) to avoid echo
          srcNode.connect(chain.input);
          if (side === "remote") {
            if (remoteAnalyser) chain.output.connect(remoteAnalyser);
            if (remoteGain) chain.output.connect(remoteGain);
          } else {
            if (localAnalyser) chain.output.connect(localAnalyser);
            if (localGain) chain.output.connect(localGain);
          }
          if (side === "remote") {
            hasRemoteAudio = true;
            if (!track.muted) {
              remoteAudioFlowing = true;
            } else {
              try {
                track.addEventListener("unmute", () => {
                  if (stopped) return;
                  remoteAudioFlowing = true;
                  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
                  maybeStartRecording();
                }, { once: true });
              } catch {}
            }
          } else {
            hasLocalAudio = true;
          }
          maybeStartRecording();
        } catch {}
      };

      const wrapSenderReplaceTrack = (sender) => {
        if (!sender || typeof sender.replaceTrack !== "function" || wrappedSenders.has(sender)) return;
        wrappedSenders.add(sender);
        const origReplace = sender.replaceTrack.bind(sender);
        sender.replaceTrack = function (nextTrack, ...rest) {
          if (nextTrack?.kind === "audio") {
            attachAudioTrack(nextTrack, "local");
          }
          return origReplace(nextTrack, ...rest);
        };
      };

      const scanPeerTracks = () => {
        if (!recEnabled || stopped) return;
        try {
          if (typeof pc.getSenders === "function") {
            for (const sender of pc.getSenders()) {
              wrapSenderReplaceTrack(sender);
              if (sender?.track?.kind === "audio") {
                attachAudioTrack(sender.track, "local");
              }
            }
          }
          if (typeof pc.getReceivers === "function") {
            for (const receiver of pc.getReceivers()) {
              if (receiver?.track?.kind === "audio") {
                attachAudioTrack(receiver.track, "remote");
              }
            }
          }
        } catch {}
      };

      const finalizeRecording = ({ discard = false } = {}) => {
        if (stopped) return;
        stopped = true;
        discardOnStop = Boolean(discard);
        activePeerControllers.delete(controller);
        clearTimers();
        if (recorder && recorder.state !== "inactive") {
          try {
            recorder.stop();
          } catch {
            closeAudioCtx();
            postRecEvent({ action: "RECORDING_SKIPPED", reason: "Recording stopped abruptly" });
          }
        } else {
          closeAudioCtx();
        }
      };

      const controller = {
        onRecEnabledChange: (enabled) => {
          if (enabled) {
            if (!stopped) {
              scanPeerTracks();
              maybeStartRecording();
            }
          } else if (recorder && recorder.state !== "inactive") {
            finalizeRecording({ discard: true });
          }
        },
        resumeAudio: tryResumeAudioCtx,
        onPageHide: () => {
          if (recorder && recorder.state !== "inactive") {
            postRecEvent({ action: "RECORDING_SKIPPED", reason: "ZIWO tab closed or reloaded" });
            finalizeRecording({ discard: true });
          }
        }
      };
      activePeerControllers.add(controller);

      pc.createOffer = function (...offerArgs) {
        if (!callDirection) callDirection = "outbound";
        scanPeerTracks();
        return origCreateOffer(...offerArgs);
      };

      if (origCreateAnswer) {
        pc.createAnswer = function (...answerArgs) {
          if (!callDirection) callDirection = "inbound";
          scanPeerTracks();
          return origCreateAnswer(...answerArgs);
        };
      }

      if (origSetRemoteDescription) {
        pc.setRemoteDescription = function (desc, ...rest) {
          if (desc?.type === "offer" && !callDirection) {
            callDirection = "inbound";
          }
          return Promise.resolve(origSetRemoteDescription(desc, ...rest)).then((r) => {
            scanPeerTracks();
            return r;
          });
        };
      }

      if (origAddTrack) {
        pc.addTrack = function (track, ...rest) {
          attachAudioTrack(track, "local");
          const sender = origAddTrack(track, ...rest);
          wrapSenderReplaceTrack(sender);
          return sender;
        };
      }

      if (origAddStream) {
        pc.addStream = function (stream, ...rest) {
          try {
            if (stream && typeof stream.getAudioTracks === "function") {
              for (const t of stream.getAudioTracks()) {
                attachAudioTrack(t, "local");
              }
            }
          } catch {}
          return origAddStream(stream, ...rest);
        };
      }

      if (origAddTransceiver) {
        pc.addTransceiver = function (trackOrKind, ...rest) {
          if (trackOrKind && typeof trackOrKind === "object" && trackOrKind.kind === "audio") {
            attachAudioTrack(trackOrKind, "local");
          }
          const tr = origAddTransceiver(trackOrKind, ...rest);
          if (tr?.sender) wrapSenderReplaceTrack(tr.sender);
          return tr;
        };
      }

      if (origClose) {
        pc.close = function (...closeArgs) {
          finalizeRecording();
          return origClose(...closeArgs);
        };
      }

      try {
        pc.addEventListener("track", (ev) => {
          if (ev?.track?.kind === "audio") {
            attachAudioTrack(ev.track, "remote");
          }
        });

        pc.addEventListener("addstream", (ev) => {
          try {
            const tracks = ev?.stream?.getAudioTracks?.();
            if (Array.isArray(tracks)) {
              for (const t of tracks) {
                attachAudioTrack(t, "remote");
              }
            }
          } catch {}
        });

        pc.addEventListener("signalingstatechange", () => {
          if (pc.signalingState === "stable") {
            scanPeerTracks();
            maybeStartRecording();
          }
        });

        const handleState = () => {
          const cs = pc.connectionState || pc.iceConnectionState || "";
          const ics = pc.iceConnectionState || "";
          if (cs === "failed" || cs === "closed" || ics === "failed" || ics === "closed") {
            finalizeRecording();
            return;
          }
          if (cs === "disconnected" || ics === "disconnected") {
            if (!disconnectTimer && !stopped) {
              disconnectTimer = setTimeout(() => {
                disconnectTimer = null;
                finalizeRecording();
              }, 4500);
            }
            return;
          }
          if (cs === "connected" || ics === "connected" || ics === "completed") {
            isConnected = true;
            if (disconnectTimer) {
              clearTimeout(disconnectTimer);
              disconnectTimer = null;
            }
            tryResumeAudioCtx();
            scanPeerTracks();
            maybeStartRecording();
          }
        };

        pc.addEventListener("connectionstatechange", handleState);
        pc.addEventListener("iceconnectionstatechange", handleState);
      } catch {}

      return pc;
    };
    WrappedRTCPeerConnection.prototype = NativeRTCPeerConnection.prototype;
    Object.setPrototypeOf(WrappedRTCPeerConnection, NativeRTCPeerConnection);
    WrappedRTCPeerConnection.__salesSnapWrapped = true;
    if (window.RTCPeerConnection) window.RTCPeerConnection = WrappedRTCPeerConnection;
    if (window.webkitRTCPeerConnection) window.webkitRTCPeerConnection = WrappedRTCPeerConnection;
  }

  const resumeAllAudio = () => {
    for (const c of activePeerControllers) {
      try { c.resumeAudio(); } catch {}
    }
  };
  window.addEventListener("pointerdown", resumeAllAudio, { capture: true, passive: true });
  window.addEventListener("keydown", resumeAllAudio, { capture: true, passive: true });
  window.addEventListener("pagehide", () => {
    for (const c of Array.from(activePeerControllers)) {
      try { c.onPageHide(); } catch {}
    }
  });

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== "salessnap-ziwo") return;
    if (msg.action === "SET_REC_ENABLED") {
      recEnabled = Boolean(msg.enabled);
      for (const c of Array.from(activePeerControllers)) {
        try { c.onRecEnabledChange(recEnabled); } catch {}
      }
    }
  });
})();
