import {Link} from "react-router-dom";

import styles from "./main.module.css";

export default function MainPage() {
    return (
        <main className={styles.landing}>
            <div className={styles.logo}>
                <h1 className={styles.logoText}>
                    <span className={styles.couch}>Couch</span>{" "}
                    <span className={styles.potato}>Potato</span>
                </h1>

                <svg
                    className={styles.logoIcon}
                    viewBox="0 0 140 110"
                    fill="none"
                    stroke="#000"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    role="img"
                    aria-label="Remote control and television"
                >
                    {
                        /*<!-- Remote + TV icon -->*/
                        <svg
                            class="logo__icon"
                            viewBox="0 0 140 110"
                            fill="none"
                            stroke="#000"
                            stroke-width="5"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            role="img"
                            aria-label="Remote control and television"
                        >
                            <rect x="30" y="6" width="104" height="66" rx="5" />
                            <line x1="62" y1="86" x2="102" y2="86" />
                            <line x1="82" y1="72" x2="82" y2="86" />

                            <rect x="4" y="32" width="26" height="72" rx="3" fill="#fff" />
                            <circle cx="11" cy="40" r="1.5" fill="#000" />
                            <circle cx="23" cy="40" r="1.5" fill="#000" />
                            <line x1="17" y1="49" x2="17" y2="59" />
                            <line x1="12" y1="54" x2="22" y2="54" />
                            <g fill="#000" stroke="none">
                                <circle cx="10" cy="68" r="1.6" />
                                <circle cx="17" cy="68" r="1.6" />
                                <circle cx="24" cy="68" r="1.6" />
                                <circle cx="10" cy="76" r="1.6" />
                                <circle cx="17" cy="76" r="1.6" />
                                <circle cx="24" cy="76" r="1.6" />
                                <circle cx="10" cy="84" r="1.6" />
                                <circle cx="17" cy="84" r="1.6" />
                                <circle cx="24" cy="84" r="1.6" />
                                <circle cx="10" cy="92" r="1.6" />
                                <circle cx="17" cy="92" r="1.6" />
                                <circle cx="24" cy="92" r="1.6" />
                            </g>
                        </svg>
                    }
                </svg>
            </div>

            <p className={styles.tagline}>The cheapest offers for movies and TV shows</p>

            <div className={styles.actions}>
                <Link to="/login" className={styles.btn}>
                    Login
                </Link>
                <Link to="/signup" className={styles.btn}>
                    Sign Up
                </Link>
            </div>
        </main>
    );
}
