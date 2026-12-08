import {useNavigate} from "react-router-dom";
import CouchPotatoLogo from "../components/CouchPotatoLogo";
import styles from "./main.module.css";

export default function MainPage() {
    const navigate = useNavigate();

    return (
        <main className={styles.landing}>
            <div className={styles.logo}>
                <h1 className={styles.logoText}>
                    <span className={styles.couch}>Couch</span>{" "}
                    <span className={styles.potato}>Potato</span>
                </h1>
                <CouchPotatoLogo className={styles.logoIcon} />
            </div>

            <p className={styles.tagline}>The cheapest offers for movies and TV shows</p>

           <div className={styles.actions}>
                <button
                    type="button"
                    className={styles.btn}
                    onClick={() => navigate("/login")}
                >
                    Login
                </button>

                <button
                    type="button"
                    className={styles.btn}
                    onClick={() => navigate("/signup")}
                >
                    Sign Up
                </button>
            </div>
        </main>
    );
}
