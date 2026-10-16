import { Routes, Route, Link } from "react-router-dom";

import AccountPage from "./pages/account";
import ReviewPage from "./pages/review";
import ProfilePage from "./pages/profile";
import SearchPage from "./pages/search";
import HomePage from "./pages/home"
import PageHeader from "./pages/header"

export default function App() {
    return (
        <div>
            <nav>
                <Link to="/show/buffy-the-vampire-slayer/reviews">Reviews</Link>{" | "}
            </nav>
            <PageHeader />
            <Routes>
                <Route path="/" element={<HomePage/>}/>
                <Route path="/account" element={<AccountPage/>} />
                <Route path="/show/buffy-the-vampire-slayer/reviews" element={<ReviewPage/>}/>
                <Route path="/profile/bobbyhill" element={<ProfilePage/>}/>
                <Route path="/search" element={<SearchPage/>}/>
            </Routes>
       </div>
  );
}
