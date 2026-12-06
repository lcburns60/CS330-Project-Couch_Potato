import React, {useState, useEffect} from "react";

import DiscoveryPanel from "../components/DiscoveryPanel";
import MediaCards from "./mediacards";

import "./search.css";
import { tmdbRequest } from "../api/tmdbClient.js";

export default function SearchPage() {
    
    // Placeholder until real search history is implemented.
    const recentSearches = [];
    const [watchNext, setWatchNext] = useState([]);
    const [topSearches, setTopSearches] = useState([]);

    useEffect(() => {
        // Fetch watch next
        tmdbRequest("movie/now_playing")
            .then(data => setWatchNext(data.results || []))
            .catch(error => console.error("Error fetching watch next:", error));

        // Fetch top searches
        tmdbRequest("trending/all/week")
            .then(data => setTopSearches(data.results || []))
            .catch(error => console.error("Error fetching top searches:", error));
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
