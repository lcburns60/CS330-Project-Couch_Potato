import {Link} from "react-router-dom";

import Icon from "../components/Icon";
import {useAuth} from "../context/AuthContext";

export default function PageHeader() {
    const {logout} = useAuth();
    return (
        <header className="site-header">
            <div className="site-header__left">
                <span className="logo">Logo</span>
                <nav className="main-nav" aria-label="Main">
                    <ul>
                        <li>
                            <Link className="nav-btn" to="/home">
                                <Icon name="home" title="Home" />
                            </Link>
                        </li>
                        <li>
                            <Link className="nav-btn" to="/profile/bobbyhill">
                                <Icon name="person" title="Profile" />
                            </Link>
                        </li>
                        <li>
                            <Link
                                className="nav-btn nav-btn--circle"
                                to="/profile/bobbyhill/library"
                            >
                                <Icon name="bookmark" title="Saved" />
                            </Link>
                        </li>
                        <li>
                            <Link className="nav-btn" to="/search">
                                <Icon name="search" title="Search" />
                            </Link>
                        </li>
                        <li>
                            <Link to="/show/buffy-the-vampire-slayer/reviews">Reviews</Link>
                        </li>
                    </ul>
                </nav>
            </div>
            <div className="header-actions">
                <Link className="profile-icon" to="/account" aria-label="Account">
                    Account
                </Link>
                <button className="header-logout" type="button" onClick={logout}>
                    Sign out
                </button>
            </div>
        </header>
    );
}
