"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./page.module.css";

type AccessUser = { user_id: string; email: string; approved: boolean; requested_at: string; gembaAdmin: boolean | null };

export default function AccessAdmin() {
  const [users, setUsers] = useState<AccessUser[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    const response = await fetch("/api/access-admin", { cache: "no-store" });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error);
    setUsers(value);
    setLoaded(true);
  }, []);
  useEffect(() => {
    const task = window.setTimeout(() => load().catch((e) => setError(e.message)), 0);
    return () => window.clearTimeout(task);
  }, [load]);

  async function update(userId: string, change: { approved: boolean } | { gembaAdmin: boolean }) {
    setBusy(userId); setError(""); setNotice("");
    try {
      const response = await fetch("/api/access-admin", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, ...change }),
      });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error);
      await load();
      setNotice("gembaAdmin" in change
        ? "Gemba yetkisi güncellendi. Kullanıcı Gemba’dan çıkıp yeniden giriş yapmalı."
        : "Yalın Tool erişimi güncellendi.");
    } catch (e) { setError(e instanceof Error ? e.message : "İşlem başarısız."); }
    finally { setBusy(""); }
  }

  return <main className={styles.page}>
    <section className={styles.panel}>
      <div className={styles.heading}>
        <div><span>YÖNETİM</span><h1>Kullanıcı Onayları</h1><p>Yalın Tool erişim taleplerini yönetin.</p></div>
        <a href="/app">Çalışma alanına dön</a>
      </div>
      {error && <div className={styles.error}>{error}</div>}
      {notice && <p role="status">{notice}</p>}
      <p>Gemba yöneticisi bulguları ve Gemba tanımlarını yönetebilir. Önce Yalın Tool erişimini onaylayın.</p>
      {users.some(item => item.gembaAdmin === null) && <p role="alert">Bazı Gemba yetkileri okunamadı. Bu hesaplarda yetki düğmesi kapalıdır; erişim onayı kullanılabilir.</p>}
      <div className={styles.list}>
        {users.map((item) => <article className={styles.row} key={item.user_id}>
          <div><strong>{item.email}</strong><small>{new Date(item.requested_at).toLocaleString("tr-TR")}</small></div>
          <div className={styles.controls}>
          <small>Gemba: {item.gembaAdmin === null ? "Kontrol edilemedi" : item.gembaAdmin ? "Yönetici" : "Yetki yok"}</small>
          <button disabled={!!busy} className={item.approved ? styles.revoke : styles.approve}
            onClick={() => update(item.user_id, { approved: !item.approved })}>
            {busy === item.user_id ? "İşleniyor…" : item.approved ? "Erişimi kaldır" : "Onayla"}
          </button>
          <button disabled={!!busy || item.gembaAdmin === null || (!item.approved && !item.gembaAdmin)}
            className={item.gembaAdmin ? styles.revoke : styles.approve}
            onClick={() => {
              if (window.confirm(`${item.email}: Gemba yönetici yetkisi ${item.gembaAdmin ? "kaldırılsın" : "verilsin"} mı?`)) {
                void update(item.user_id, { gembaAdmin: !item.gembaAdmin });
              }
            }}>
            {item.gembaAdmin ? "Gemba yetkisini kaldır" : "Gemba yöneticisi yap"}
          </button>
          </div>
        </article>)}
        {!users.length && !error && <p>{loaded ? "Kullanıcı bulunamadı." : "Yükleniyor…"}</p>}
      </div>
    </section>
  </main>;
}
