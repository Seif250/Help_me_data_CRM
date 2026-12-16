/** SalesSnap — ZIWO Call Audio Capture Hook (MAIN world): mixes local + remote WebRTC audio for Call AI summary */
(() => {
  "use strict";

  let recEnabled = false;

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
      let analyser = null;
      let vadTimer = null;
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
        if (vadTimer) {
          clearInterval(vadTimer);
          vadTimer = null;
        }
      };

      const closeAudioCtx = () => {
        analyser = null;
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
          window.postMessage({ source: "salessnap-ziwo-rec", ...payload }, "*");
        } catch {}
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
          const opts = { audioBitsPerSecond: 16000 };
          if (mimeType) opts.mimeType = mimeType;
          const mr = new MediaRecorder(dest.stream, opts);
          const actualMime = mr.mimeType || mimeType || "audio/webm";
          chunks = [];
          startedAt = Date.now();
          vadSamples = 0;
          speechSamples = 0;

          if (vadTimer) {
            clearInterval(vadTimer);
            vadTimer = null;
          }
          if (analyser) {
            const vadBuf = new Uint8Array(analyser.fftSize);
            vadTimer = setInterval(() => {
              if (!analyser || !audioCtx || audioCtx.state !== "running") return;
              try {
                analyser.getByteTimeDomainData(vadBuf);
                let sumSq = 0;
                for (let i = 0; i < vadBuf.length; i++) {
                  const v = (vadBuf[i] - 128) / 128;
                  sumSq += v * v;
                }
                const rms = Math.sqrt(sumSq / vadBuf.length);
                vadSamples++;
                if (rms > 0.012) speechSamples++;
              } catch {}
            }, 400);
          }

          mr.ondataavailable = (ev) => {
            if (ev && ev.data && ev.data.size > 0) {
              chunks.push(ev.data);
            }
          };

          mr.onstop = () => {
            clearTimers();
            closeAudioCtx();
            const endedAt = Date.now();
            const durationSec = Math.max(0, Math.round((endedAt - startedAt) / 1000));
            const blob = new Blob(chunks, { type: actualMime });
            chunks = [];
            const speechSec = speechSamples * 0.4;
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

          mr.start(1000);
          recorder = mr;
          postRecEvent({ action: "RECORDING_STARTED", startedAt, direction: callDirection });
          maxTimer = setTimeout(() => {
            finalizeRecording();
          }, 25 * 60 * 1000);
        } catch {}
      };

      const attachAudioTrack = (track, side) => {
        if (!recEnabled || stopped) return;
        if (!track || track.kind !== "audio" || track.readyState === "ended") return;
        const tid = track.id || `${side}-${attachedTrackIds.size}`;
        if (attachedTrackIds.has(tid)) return;
        attachedTrackIds.add(tid);

        try {
          if (!audioCtx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            audioCtx = new Ctx();
            dest = audioCtx.createMediaStreamDestination();
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 256;
          }
          if (audioCtx.state === "suspended") {
            audioCtx.resume().catch(() => {});
          }
          const srcStream = new MediaStream([track]);
          const srcNode = audioCtx.createMediaStreamSource(srcStream);
          // Connect ONLY to MediaStreamDestination + AnalyserNode (never speakers) to avoid echo
          srcNode.connect(dest);
          if (analyser) srcNode.connect(analyser);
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

      const finalizeRecording = () => {
        if (stopped) return;
        stopped = true;
        clearTimers();
        if (recorder && recorder.state !== "inactive") {
          try {
            recorder.stop();
          } catch {
            closeAudioCtx();
          }
        } else {
          closeAudioCtx();
        }
      };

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
          if (cs === "connected" || ics === "connected" || ics === "completed") {
            isConnected = true;
            if (disconnectTimer) {
              clearTimeout(disconnectTimer);
              disconnectTimer = null;
            }
            if (audioCtx && audioCtx.state === "suspended") {
              audioCtx.resume().catch(() => {});
            }
            scanPeerTracks();
            maybeStartRecording();
            return;
          }
          if (cs === "failed" || cs === "closed" || ics === "failed" || ics === "closed") {
            finalizeRecording();
            return;
          }
          if (cs === "disconnected" || ics === "disconnected") {
            if (!disconnectTimer && !stopped) {
              disconnectTimer = setTimeout(() => {
                disconnectTimer = null;
                finalizeRecording();
              }, 1500);
            }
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

  window.addEventListener("message", (event) => {
    const msg = event.data;
    if (!msg || msg.source !== "salessnap-ziwo") return;
    if (msg.action === "SET_REC_ENABLED") {
      recEnabled = Boolean(msg.enabled);
    }
  });
})();
