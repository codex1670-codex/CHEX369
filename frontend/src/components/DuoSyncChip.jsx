import { useEffect, useRef, useState } from 'react';
import { api, inDuoSync } from '../api.js';
import { connectSocket } from '../socket.js';
import { describeActivity, isDeletionKind } from '../duosyncUi.js';
import '../duosync.css';

// Always-visible DuoSync awareness, shown only while a connection is active:
//   * a small chip whenever your partner has your account open ("viewing you"), and
//   * a pop-up when your partner deletes a message, photo or video (the preview is in DuoSync → Activity).
// Both people can therefore always see that the connection exists and what it is doing.
export default function DuoSyncChip({ onOpen }) {
  const [partner, setPartner] = useState(null);       // { username, displayName } while connected
  const [viewing, setViewing] = useState(false);
  const [toast, setToast] = useState(null);
  const timer = useRef(null);

  useEffect(() => {
    if (inDuoSync()) return undefined;               // inside a view the page itself shows the banner
    let alive = true;
    const load = () => api.duoStatus().then(r => {
      if (!alive) return;
      const l = r.link;
      setPartner(l && l.status === 'active' ? l.partner : null);
      setViewing(!!(l && l.status === 'active' && l.partnerViewingYou));
    }).catch(() => {});
    load();
    const s = connectSocket();
    const onStatus = () => load();
    const onViewing = (p) => setViewing(!!p?.viewing);
    const onActivity = (item) => {
      if (item.isYou || !isDeletionKind(item.kind)) return;
      const d = describeActivity(item, item.subject?.displayName || item.subject?.username);
      clearTimeout(timer.current);
      setToast(d);
      timer.current = setTimeout(() => setToast(null), 6000);
    };
    s.on('duosync:status', onStatus); s.on('duosync:viewing', onViewing); s.on('duosync:activity', onActivity);
    return () => { alive = false; clearTimeout(timer.current); s.off('duosync:status', onStatus); s.off('duosync:viewing', onViewing); s.off('duosync:activity', onActivity); };
  }, []);

  if (!partner) return null;
  return (
    <>
      {toast && <div className="ds-toast" role="status" onClick={() => { setToast(null); onOpen?.(); }}><span aria-hidden="true">{toast.icon}</span><span>{toast.text}. Tap to see the preview.</span></div>}
      {viewing && <button type="button" className="ds-chip" onClick={onOpen}>👁 {partner.displayName || partner.username} is viewing your account · chats view-only</button>}
    </>
  );
}
