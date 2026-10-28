// useState lets the component remember form values
import {useState} from "react";

// styles for this page only (everything is scoped under .review-page)
import "./review.css";

// SVG path that draws a five-point star in a 24x24 box
const STAR_PATH =
    "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z";

// The review page. The shared header is added by the router (MainLayout), not here.
export default function ReviewPage() {
    // read ?title= and ?poster= from the URL (for example ?title=Buffy)
    const params = new URLSearchParams(window.location.search);
    const showTitle = params.get("title") || "Title of the Show";
    const posterUrl = params.get("poster");

    // form state
    const [reviewTitle, setReviewTitle] = useState("");
    const [specifyDate, setSpecifyDate] = useState(false);
    const [date, setDate] = useState("");
    const [body, setBody] = useState("");
    const [rating, setRating] = useState(0); // clicked stars (0 = none)
    const [hover, setHover] = useState(0); // stars under the mouse (0 = none)
    const [tags, setTags] = useState("");
    const [spoilers, setSpoilers] = useState(false);
    const [saved, setSaved] = useState(false);

    // runs when "Post review" is clicked
    function handleSubmit(e) {
        // stop the browser from reloading the page
        e.preventDefault();

        // build one review object from the form values
        const review = {
            show: showTitle,
            title: reviewTitle.trim(),
            body: body.trim(),
            tags: tags
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean),
            spoilers,
            date: specifyDate ? date : null,
            rating,
            createdAt: new Date().toISOString()
        };

        // save to localStorage so the account page can list it later
        try {
            const all = JSON.parse(localStorage.getItem("reviews")) || [];
            all.push(review);
            localStorage.setItem("reviews", JSON.stringify(all));
            setSaved(true);
        } catch {
            alert("Storage Error: Unable to save review. Please check your browser settings.");
        }
    }

    // stars shown as filled: hovered value if hovering, otherwise the clicked rating
    const shown = hover || rating;

    return (
        <main className="review-page">
            <form onSubmit={handleSubmit}>
                {/* poster image if the URL has one, otherwise the word "Poster" */}
                <div
                    className="poster"
                    style={
                        posterUrl ? {background: `center / cover url("${posterUrl}")`} : undefined
                    }
                >
                    {!posterUrl && "Poster"}
                </div>

                {/* right column: heading, title, date, review text */}
                <div className="fields">
                    <h1>
                        <em>I watched...</em> <cite>{showTitle}</cite>
                    </h1>

                    <p className="row">
                        <label htmlFor="review-title">Title your review:</label>
                        <input
                            id="review-title"
                            type="text"
                            name="review-title"
                            required
                            value={reviewTitle}
                            onChange={(e) => setReviewTitle(e.target.value)}
                        />
                    </p>

                    {/* checkbox that reveals a date picker */}
                    <p className="row indent">
                        <input
                            id="specify-date"
                            type="checkbox"
                            checked={specifyDate}
                            onChange={(e) => setSpecifyDate(e.target.checked)}
                        />
                        <label htmlFor="specify-date">Specify the date</label>
                        {specifyDate && (
                            <input
                                type="date"
                                value={date}
                                onChange={(e) => setDate(e.target.value)}
                            />
                        )}
                    </p>

                    {/* wrapper that gives the textarea its two cut corners */}
                    <div className="review-box">
                        <textarea
                            id="review-body"
                            name="review-body"
                            placeholder="Add a review"
                            required
                            value={body}
                            onChange={(e) => setBody(e.target.value)}
                        />
                    </div>
                </div>

                {/* bottom-left: tags, spoilers, submit */}
                <div className="side">
                    <p className="row">
                        <label htmlFor="review-tags">Tags:</label>
                        <input
                            id="review-tags"
                            type="text"
                            name="review-tags"
                            className="tags-input"
                            placeholder="e.g. Netflix"
                            value={tags}
                            onChange={(e) => setTags(e.target.value)}
                        />
                    </p>
                    <p className="row indent-small">
                        <input
                            id="does-contain-spoilers"
                            type="checkbox"
                            name="does-contain-spoilers"
                            checked={spoilers}
                            onChange={(e) => setSpoilers(e.target.checked)}
                        />
                        <label htmlFor="does-contain-spoilers">Contains Spoilers</label>
                    </p>
                    <button type="submit" className="post">
                        Post review
                    </button>
                    {saved && <p className="saved">Review saved!</p>}
                </div>

                {/* bottom-right: five-star rating */}
                <div className="rating">
                    <span className="label">Rating:</span>
                    {/* leaving the stars clears the hover preview */}
                    <div role="radiogroup" aria-label="Rating" onMouseLeave={() => setHover(0)}>
                        {[1, 2, 3, 4, 5].map((n) => (
                            <button
                                key={n}
                                type="button"
                                role="radio"
                                aria-checked={rating === n}
                                aria-label={`${n} star${n > 1 ? "s" : ""}`}
                                className={`star ${n <= shown ? "on" : ""}`}
                                // clicking the same star again clears the rating
                                onClick={() => setRating(rating === n ? 0 : n)}
                                onMouseEnter={() => setHover(n)}
                            >
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path d={STAR_PATH} />
                                </svg>
                            </button>
                        ))}
                    </div>
                </div>
            </form>
        </main>
    );
}
