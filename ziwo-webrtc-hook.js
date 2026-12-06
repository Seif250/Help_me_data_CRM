/** SalesSnap — ZIWO WebRTC Hook (MAIN world): returns media-less SDP offer when enabled so server rejects call without ringing or closing WebSocket */
(() => {
  "use strict";

  let enabled = false;
  const EMPTY_MEDIA_SDP = "v=0\r\no=- 0 0 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n";

  const NativeRTCPeerConnection = window.RTCPeerConnection || window.webkitRTCPeerConnection;
  if (NativeRTCPeerConnection && !NativeRTCPeerConnection.__salesSnapWrapped) {
    const WrappedRTCPeerConnection = function (...args) {
      const pc = new NativeRTCPeerConnection(...args);
      const origCreateOffer = pc.createOffer.bind(pc);
      const origSetLocalDescription = pc.setLocalDescription.bind(pc);

      pc.createOffer = function (...offerArgs) {
        if (enabled) {
          return Promise.resolve({ type: "offer", sdp: EMPTY_MEDIA_SDP });
        }
        return origCreateOffer(...offerArgs);
      };

      pc.setLocalDescription = function (desc, ...rest) {
        if (enabled && desc?.type === "offer") {
          return origSetLocalDescription(desc, ...rest).catch(() => undefined);
        }
        return origSetLocalDescription(desc, ...rest);
      };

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
    if (!msg || msg.source !== "salessnap-ziwo" || msg.action !== "SET_ENABLED") return;
    enabled = Boolean(msg.enabled);
  });
})();
