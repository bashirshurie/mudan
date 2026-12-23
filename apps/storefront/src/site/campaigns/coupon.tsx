'use client';
import { useState } from 'react';
import styles from './campaign.module.css';

export function Coupon({ code, so }: { code: string; so: boolean }) {
    const [message, setMessage] = useState('');
    return (
        <div className={styles.coupon}>
            <strong>{code}</strong>
            <button
                className="link"
                type="button"
                onClick={async () => {
                    try {
                        await navigator.clipboard.writeText(code);
                        setMessage(so ? 'Waa la guuriyey' : 'Copied');
                    } catch {
                        setMessage(so ? 'Dooro koodhka oo guuri.' : 'Select the code to copy it manually.');
                    }
                }}
            >
                {so ? 'Guuri koodhka' : 'Copy code'}
            </button>
            <span role="status">{message}</span>
            <small>
                {so
                    ? 'Geli koodhka markaad dalabka dhammaystirayso si aad u hubiso in qiimo-dhimistu kuu shaqaynayso.'
                    : 'Enter this code at checkout to check whether your order qualifies.'}
            </small>
        </div>
    );
}
