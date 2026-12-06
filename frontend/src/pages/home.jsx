import {useEffect, useState} from "react";

import DiscoveryPanel from "../components/DiscoveryPanel";
import MediaCards from "./mediacards";

import "./home.css";
import { tmdbRequest } from "../api/tmdbClient.js";

// Home page component
export default function HomePage() {
    // State for storing movie lists
    const [recommended, setRecommended] = useState([]);
    const [trending, setTrending] = useState([]);
    const [newReleases, setNewReleases] = useState([]);

    // Fetch movie data from the backend TMDB API caller on component mount
    useEffect(() => {
        async function load(path, setter) {
            try {
                const data = await tmdbRequest(path);
                setter(data.results || []);
            } catch (error) {
                console.error("TMDB fetch failed", error);
            }
        }

        // Load initial movie data
        load("movie/top_rated", setRecommended);
        load("trending/all/week", setTrending);
        load("movie/now_playing", setNewReleases);
    }, []);

    // Define sections for rendering movie lists
    const sections = [
        { title: "Recommended", items: recommended },
        { title: "Trending", items: trending },
        { title: "New Releases", items: newReleases }
    ];

    // Render the home page with discovery panel and movie sections
    return (
        <main>
            <DiscoveryPanel />
            <div className="content">
                <MediaCards sections={sections} />
            </div>
        </main>
    )
}