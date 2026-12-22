// Видеозвонки: WebRTC, сигнализация через WebSocket. Экран звонка и входящего вызова.
import { AnimatePresence, motion } from "framer-motion";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { api } from "../lib/api";
import * as RT from "../lib/realtime";
import { useFeedback } from "./feedback";
import Icon from "./Icon";
import { Avatar } from "./ui";

const CallLayer = forwardRef(function CallLayer(_, ref) {
  const { toast } = useFeedback();
  const [ui, setUi] = useState({ state: "idle", peer: null, status: "", mic: true, cam: true });
  const s = useRef({ pc: null, local: null, callId: null, state: "idle", pendingIce: [], ice: null, ring: null });
  const localVideo = useRef(null);
  const remoteVideo = useRef(null);

  const set = (patch) => {
    if (patch.state) s.current.state = patch.state;
    setUi((u) => ({ ...u, ...patch }));
  };

  async function getMedia() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Видеозвонки работают только через https:// и в современном браузере.");
    try { s.current.local = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: true }); }
    catch {
      try { s.current.local = await navigator.mediaDevices.getUserMedia({ audio: true }); }
      catch { throw new Error("Разрешите доступ к камере и микрофону, чтобы позвонить."); }
    }
  }

  async function makePC() {
    if (!s.current.ice) s.current.ice = (await api("/api/calls/config")).ice_servers;
    const pc = new RTCPeerConnection({ iceServers: s.current.ice });
    s.current.pc = pc;
    s.current.local.getTracks().forEach((t) => pc.addTrack(t, s.current.local));
    pc.ontrack = (e) => { if (remoteVideo.current) remoteVideo.current.srcObject = e.streams[0]; };
    pc.onicecandidate = (e) => e.candidate && RT.send({ type: "call.signal", call_id: s.current.callId, data: { candidate: e.candidate } });
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") set({ status: "Идёт разговор" });
      if (pc.connectionState === "failed") { toast("Связь прервалась", { type: "error" }); hangup(); }
    };
  }

  function startRing() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const beep = () => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 660; g.gain.value = 0.15; o.connect(g); g.connect(ctx.destination);
        o.start(); o.stop(ctx.currentTime + 0.4);
      };
      beep();
      const t = setInterval(beep, 1500);
      s.current.ring = () => { clearInterval(t); ctx.close(); };
    } catch { /* без звука */ }
    navigator.vibrate?.([400, 200, 400, 200, 400]);
  }
  const stopRing = () => { s.current.ring?.(); s.current.ring = null; navigator.vibrate?.(0); };

  function cleanup(msg) {
    stopRing();
    s.current.pc?.close(); s.current.pc = null;
    s.current.local?.getTracks().forEach((t) => t.stop()); s.current.local = null;
    s.current.callId = null; s.current.pendingIce = [];
    set({ state: "idle", peer: null, status: "", mic: true, cam: true });
    if (msg) toast(msg);
  }

  // видео подключаем, когда экран звонка появился
  useEffect(() => {
    if (localVideo.current && s.current.local) localVideo.current.srcObject = s.current.local;
  }, [ui.state]);

  async function start(peer) {
    if (s.current.state !== "idle") return toast("Вы уже в звонке");
    if (!RT.isOpen()) return toast("Нет связи с сервером. Проверьте интернет.", { type: "error" });
    try { await getMedia(); } catch (e) { return toast(e.message, { type: "error" }); }
    set({ state: "calling", peer, status: "Звоним…" });
    RT.send({ type: "call.invite", to: peer.id });
  }
  useImperativeHandle(ref, () => ({ start }));

  async function accept() {
    stopRing();
    try { await getMedia(); } catch (e) { RT.send({ type: "call.reject", call_id: s.current.callId }); return cleanup(e.message); }
    set({ state: "active", status: "Соединяем…" });
    await makePC();
    RT.send({ type: "call.accept", call_id: s.current.callId });
  }
  const reject = () => { if (s.current.callId) RT.send({ type: "call.reject", call_id: s.current.callId }); cleanup(); };
  const hangup = () => { if (s.current.callId) RT.send({ type: "call.end", call_id: s.current.callId }); cleanup(); };

  const toggle = (kind) => {
    const t = kind === "mic" ? s.current.local?.getAudioTracks()[0] : s.current.local?.getVideoTracks()[0];
    if (!t) return;
    t.enabled = !t.enabled;
    set({ [kind]: t.enabled });
  };

  RT.useRealtime("call.ringing", (m) => { if (s.current.state === "calling") { s.current.callId = m.call_id; set({ status: "Идёт вызов…" }); } });
  RT.useRealtime("call.unavailable", () => cleanup("Собеседник сейчас не в сети. Мы отправили ему уведомление о звонке."));
  RT.useRealtime("call.busy", () => cleanup("Собеседник сейчас разговаривает. Попробуйте позже."));
  RT.useRealtime("call.rejected", (m) => m.call_id === s.current.callId && cleanup("Звонок отклонён"));
  RT.useRealtime("call.ended", (m) => m.call_id === s.current.callId && cleanup(m.reason === "timeout" ? "Никто не ответил" : "Звонок завершён"));
  RT.useRealtime("call.handled", (m) => m.call_id === s.current.callId && s.current.state === "incoming" && cleanup());
  RT.useRealtime("call.incoming", (m) => {
    if (s.current.state !== "idle") { RT.send({ type: "call.reject", call_id: m.call_id }); return; }
    s.current.callId = m.call_id;
    set({ state: "incoming", peer: m.from });
    startRing();
  });
  RT.useRealtime("call.accepted", async (m) => {
    if (m.call_id !== s.current.callId || s.current.state !== "calling") return;
    set({ state: "active", status: "Соединяем…" });
    await makePC();
    const offer = await s.current.pc.createOffer();
    await s.current.pc.setLocalDescription(offer);
    RT.send({ type: "call.signal", call_id: s.current.callId, data: { sdp: s.current.pc.localDescription } });
  });
  RT.useRealtime("call.signal", async (m) => {
    const pc = s.current.pc;
    if (m.call_id !== s.current.callId || !pc) return;
    const d = m.data || {};
    if (d.sdp) {
      await pc.setRemoteDescription(d.sdp);
      if (d.sdp.type === "offer") {
        await pc.setLocalDescription(await pc.createAnswer());
        RT.send({ type: "call.signal", call_id: s.current.callId, data: { sdp: pc.localDescription } });
      }
      for (const c of s.current.pendingIce.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    } else if (d.candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(d.candidate).catch(() => {});
      else s.current.pendingIce.push(d.candidate);
    }
  });

  const CallBtn = ({ icon, label, cls = "", onClick }) => (
    <div>
      <motion.button className={`call-btn ${cls}`} onClick={onClick} whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.9 }} aria-label={label}>
        <Icon name={icon} />
      </motion.button>
      <span className="call-btn-label">{label}</span>
    </div>
  );

  return (
    <AnimatePresence>
      {ui.state === "incoming" && (
        <motion.div key="in" className="incoming" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18 }}>
            <Avatar name={ui.peer?.full_name} path={ui.peer?.avatar_path} />
          </motion.div>
          <div><div style={{ opacity: 0.75 }}>Входящий видеозвонок</div><h2 style={{ margin: "6px 0 0" }}>{ui.peer?.full_name}</h2></div>
          <div className="call-controls" style={{ position: "static", marginTop: 36 }}>
            <CallBtn icon="call" label="Отклонить" cls="end" onClick={reject} />
            <motion.div animate={{ y: [0, -6, 0] }} transition={{ duration: 1.2, repeat: Infinity }}>
              <CallBtn icon="video" label="Ответить" cls="accept" onClick={accept} />
            </motion.div>
          </div>
        </motion.div>
      )}
      {(ui.state === "calling" || ui.state === "active") && (
        <motion.div key="call" className="call-screen" initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
          <video ref={remoteVideo} id="remoteVideo" autoPlay playsInline />
          <motion.video ref={localVideo} id="localVideo" autoPlay playsInline muted drag dragMomentum={false}
            initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} />
          <div className="call-info"><b>{ui.peer?.full_name}</b><span>{ui.status}</span></div>
          <div className="call-controls">
            <CallBtn icon="mic" label="Микрофон" cls={ui.mic ? "" : "off"} onClick={() => toggle("mic")} />
            <CallBtn icon="camera" label="Камера" cls={ui.cam ? "" : "off"} onClick={() => toggle("cam")} />
            <CallBtn icon="call" label="Завершить" cls="end" onClick={hangup} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
});

export default CallLayer;
