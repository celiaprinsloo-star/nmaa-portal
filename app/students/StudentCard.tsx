"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./studentCard.module.css";

export type StudentCardDetails = { name: string; school: string; membershipNumber: string };

export default function StudentCard({ card, onClose }: { card: StudentCardDetails; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [logoReady, setLogoReady] = useState(false);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return createPortal(
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="student-card-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <header className={styles.toolbar}>
        <h2 id="student-card-title">Student card</h2>
        <div className="row-actions">
          <button className="secondary-button compact" onClick={onClose} type="button">Close</button>
          <button className="primary-button compact" disabled={!logoReady} onClick={() => window.print()} type="button">Print card</button>
        </div>
      </header>
      {logoError ? <p className={styles.error} role="alert">The NMAA logo could not load. Reopen the card to try again.</p> : null}
      <article className={styles.card} aria-label="NMAA South Africa membership card">
        <div className={styles.brand}>
          <Image src="/nmaa-logo.png" alt="NMAA logo" width={46} height={46} unoptimized
            onLoad={() => setLogoReady(true)} onError={() => setLogoError(true)} />
          <div><strong>NMAA South Africa</strong><span>Student membership</span></div>
        </div>
        <div className={styles.member}>
          <strong>{card.name}</strong>
          <span>{card.school}</span>
        </div>
        <div className={styles.number}><span>Membership number</span><strong>{card.membershipNumber}</strong></div>
      </article>
    </dialog>, document.body,
  );
}
