import DiscoveryPanel from "../components/DiscoveryPanel";
import MediaCards from "./mediacards";

const sections = [{title: "Recent Searches"}, {title: "Watch Next"}];

export default function SearchPage() {
    return (
        <main>
            <DiscoveryPanel showSearch />
            <div className="content">
                <MediaCards sections={sections} />
            </div>
            <link rel="preconnect" href="https://fonts.gstatic.com" />
            <link
                href="https://fonts.googleapis.com/css2?family=Spectral:ital,wght@0,400;0,500;1,400&display=swap"
                rel="stylesheet"
            />
            <section class="search-panel" aria-label="Search">
                <button class="search-btn" type="button" aria-label="Search">
                    <svg class="icon" aria-hidden="true">
                        <use href="#icon-search" />
                    </svg>
                </button>
                <input
                    class="search-input"
                    type="search"
                    name="q"
                    placeholder=""
                    aria-label="Search titles"
                />
                <button class="filter-btn" type="button" aria-label="Filters">
                    <svg class="icon" aria-hidden="true">
                        <use href="#icon-sliders" />
                    </svg>
                </button>
                <div class="category-tabs" role="group" aria-label="Categories">
                    <button type="button" aria-pressed="false">
                        Movies
                    </button>
                    <button type="button" aria-pressed="false">
                        TV
                    </button>
                    <button type="button" aria-pressed="false">
                        Streaming Services
                    </button>
                    <button type="button" aria-pressed="false">
                        New &amp; Popular
                    </button>
                    <button type="button" aria-pressed="false">
                        Comedy
                    </button>
                    <button type="button" aria-pressed="false">
                        Horror
                    </button>
                </div>
                <div class="recent">
                    <span class="recent__label">Recent Searches:</span>
                    <ul class="recent-list"></ul>
                </div>
            </section>
            <div class="content">
                <MediaCards sectionTitle={"Top Searches"} />
                <MediaCards sectionTitle={"Watch Next"} />
            </div>
        </main>
    );
}
