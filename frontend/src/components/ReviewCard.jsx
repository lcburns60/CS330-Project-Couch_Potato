import RatingStars from "./RatingStars";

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
