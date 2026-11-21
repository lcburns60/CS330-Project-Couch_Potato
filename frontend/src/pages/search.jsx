import React, {useState, useEffect} from "react";

import DiscoveryPanel from "../components/DiscoveryPanel";
import MediaCards from "./mediacards";

import "./search.css";

const TMDB_API_KEY = import.meta.env.VITE_TMDB_API_KEY;
const BASE_URL = "https://api.themoviedb.org/3";

export default function SearchPage() {
    const [recentSearches, setRecentSearches] = useState([]);
    const [watchNext, setWatchNext] = useState([]);
    const [topSearches, setTopSearches] = useState([]);

    useEffect(() => {
        // Fetch recent searches
        fetch(`${BASE_URL}/search/movie?api_key=${TMDB_API_KEY}`)
            .then((response) => response.json())
            .then((data) => setRecentSearches(data.results))
            .catch((error) => console.error("Error fetching recent searches:", error));

        // Fetch watch next
        fetch(`${BASE_URL}/movie/now_playing?api_key=${TMDB_API_KEY}`)
            .then((response) => response.json())
            .then((data) => setWatchNext(data.results))
            .catch((error) => console.error("Error fetching watch next:", error));

        // Fetch top searches
        fetch(`${BASE_URL}/trending/movie/week?api_key=${TMDB_API_KEY}`)
            .then((response) => response.json())
            .then((data) => setTopSearches(data.results))
            .catch((error) => console.error("Error fetching top searches:", error));
    }, []);

    const sections = [
        {title: "Recent Searches", items: recentSearches},
        {title: "Watch Next", items: watchNext},
        {title: "Top Searches", items: topSearches}
    ];

    return (
        <main>
            <DiscoveryPanel showSearch />
            <div className="content">
                <MediaCards sections={sections} />
            </div>
        </main>
    );
}
