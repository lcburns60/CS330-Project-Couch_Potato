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
            <div class="content">
                <MediaCards sectionTitle={"Top Searches"} />
                <MediaCards sectionTitle={"Watch Next"} />
            </div>
        </main>
    );
}
