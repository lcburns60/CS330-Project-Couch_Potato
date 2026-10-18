import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import {Routes, Route, Link, BrowserRouter, Outlet} from "react-router-dom";

import AccountPage from "./pages/account";
import ReviewPage from "./pages/review";
import ProfilePage from "./pages/profile";
import SearchPage from "./pages/search";
import HomePage from "./pages/home"
import LoginPage from "./pages/login"
import PageHeader from "./pages/header"

function Layout() {
    return (
        <>
            <PageHeader/>
            <Outlet/>
        </>
    );
}

createRoot(document.getElementById('root')).render(
    <StrictMode>
        <BrowserRouter>
            <Routes>
                <Route path="/" element={<Layout/>}>
                    <Route index element={<HomePage/>}/>
                    <Route path="/account" element={<AccountPage/>}/>
                    <Route path="/show/buffy-the-vampire-slayer/reviews" element={<ReviewPage/>}/>
                    <Route path="/profile/bobbyhill" element={<ProfilePage/>}/>
                    <Route path="/search" element={<SearchPage/>}/>
                    <Route path="/login" element={<LoginPage/>}/>
                </Route>
            </Routes>
        </BrowserRouter>
    </StrictMode>
)
