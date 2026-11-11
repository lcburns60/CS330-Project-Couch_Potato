import {useEffect, useState} from "react";

import DiscoveryPanel from "../components/DiscoveryPanel";
import MediaCards from "./mediacards";

import "./home.css";

// TMDB API configuration
const TMDB_API_KEY = import.meta.env.VITE_TMDB_API_KEY;
const BASE_URL = "https://api.themoviedb.org/3";

// Home page component
export default function HomePage() {
    // State for storing movie lists
    const [recommended, setRecommended] = useState([]);
    const [trending, setTrending] = useState([]);
    const [newReleases, setNewReleases] = useState([]);

    // Fetch movie data from TMDB API on component mount
    useEffect(() => {
        async function load(path, setter) {
            try {
                const res = await fetch(`${BASE_URL}/${path}?api_key=${TMDB_API_KEY}`);
                if (!res.ok) {
                    throw new Error(res.status);
                }
                const data = await res.json();
                setter(data.results || []);
            } catch (error) {
                console.error("TMDB fetch failed", err);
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