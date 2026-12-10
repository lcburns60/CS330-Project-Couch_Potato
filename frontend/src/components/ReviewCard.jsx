/**
 * ReviewCard.jsx
 *
 * Provides a reusable component for displaying user reviews in a
 * consistent card layout throughout the application.
 *
 * Displays the review's author or associated show, star rating,
 * title, optional date, and review text. Provides fallback values
 * when review properties are missing.
 *
 * Public component: ReviewCard.
 */

import RatingStars from "./RatingStars";

/**
 * Renders an individual review using the specified visual variant.
 *
 * @param {Object} props - Component configuration.
 * @param {Object} props.review - Review data to display.
 * @param {string} [props.variant="compact"] - CSS styling variant.
 * @returns {JSX.Element} A formatted review card.
 */
export default function ReviewCard({review, variant = "compact"}) {
    return (
        <article className={`shared-review-card shared-review-card--${variant}`}>
            <div className="shared-review-card__heading">
                <strong>{review.name || review.show || "Viewer"}</strong>
                <RatingStars rating={Number(review.rating) || 0} />
            </div>
            <h3>{review.title || "Untitled review"}</h3>
            {review.date && <time>{review.date}</time>}
            <p>{review.text || review.body || ""}</p>
        </article>
    );
}