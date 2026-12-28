import { useEffect, useState } from "react";
import type { Opening } from "../useShop.ts";
import { Card } from "./Card.tsx";

interface Props {
  opening: Opening | null;
  onRetry: () => void;
  onDone: () => void;
  busy: boolean;
}

/** The pack for sale, then the bought pack, then the card pulled from it. */
export function PackStage({ opening, onRetry, onDone, busy }: Props) {
  const [torn, setTorn] = useState(false);
  const packId = opening?.packId;
  useEffect(() => setTorn(false), [packId]);

  const reveal = opening?.reveal ?? null;
  const ready = reveal !== null && !torn;
  const state = torn ? "torn" : ready ? "ready" : opening && !opening.error ? "drawing" : "sealed";

  return (
    <section className="stage" aria-label="Your pack">
      <div className={`pack-scene is-${state}`}>
        {reveal && (
          <div className="card-slot" aria-hidden={!torn}>
            <div className="card-flip">
              <div className="card-back" />
              <Card reveal={reveal} />
            </div>
          </div>
        )}
        <button
          type="button"
          className="pack"
          disabled={!ready}
          onClick={() => setTorn(true)}
          aria-label={ready ? "Tear the pack open" : "Sealed pack"}
        >
          <span className="pack-strip" />
          <span className="pack-body">
            <span className="pack-name">
              Stock
              <br />
              Packs
            </span>
            <svg viewBox="0 0 200 120" aria-hidden="true">
              <path className="pack-sun" d="M20 120a80 80 0 0 1 160 0z" />
              <path className="pack-bars" d="M48 120V92h20v28zM78 120V74h20v46zM108 120V82h20v38zM138 120V44h20v76z" />
            </svg>
            <span className="pack-note">1 card of mock mTSLA</span>
          </span>
        </button>
      </div>

      <div className="stage-status" aria-live="polite">
        {state === "drawing" && <p>Drawing your card. This takes about ten seconds.</p>}
        {state === "ready" && (
          <button type="button" className="button" onClick={() => setTorn(true)}>
            Tear it open
          </button>
        )}
        {torn && reveal && (
          <div className="stage-result">
            <p>
              You pulled a <strong>{reveal.tier}</strong>. The {reveal.amount} mTSLA is in your wallet.
            </p>
            <div className="row">
              <button type="button" className="button" onClick={onDone}>
                Done
              </button>
              {reveal.txHash && (
                <a href={`https://stellar.expert/explorer/testnet/tx/${reveal.txHash}`} target="_blank" rel="noreferrer">
                  View the transaction
                </a>
              )}
            </div>
          </div>
        )}
        {opening?.error && (
          <>
            <p role="alert">{opening.error}</p>
            <p>Your pack is safe. If it cannot be opened within about 5 minutes, you can refund it.</p>
            <div className="row">
              <button type="button" className="button" onClick={onRetry} disabled={busy}>
                Retry
              </button>
              <button type="button" className="button-quiet" onClick={onDone}>
                Later
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
