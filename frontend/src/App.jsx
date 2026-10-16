import { Routes, Route, Link } from "react-router-dom";

import AccountPage from "./pages/account";
import ReviewPage from "./pages/review";
import ProfilePage from "./pages/profile";
import SearchPage from "./pages/search";

export default function App() {
    return (
        <div>
            <nav>
                <Link to="/account">Account</Link>{" | "}
                <Link to="/show/buffy-the-vampire-slayer/reviews">Reviews</Link>{" | "}
                <Link to="/profile/bobbyhill">Your Profile</Link>{" | "}
                <Link to="/search">Search</Link>{" | "}
            </nav>
            <Routes>
                <Route path="/account" element={<AccountPage/>} />
                <Route path="/show/buffy-the-vampire-slayer/reviews" element={<ReviewPage/>}/>
                <Route path="/profile/bobbyhill" element={<ProfilePage/>}/>
                <Route path="/search" element={<SearchPage/>}/>
            </Routes>
       </div>
  );
}
