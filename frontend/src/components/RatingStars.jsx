import "./RatingStars.css";

export default function RatingStars({rating = 0, interactive = false, onChange, size = "medium"}) {
    const stars = [1, 2, 3, 4, 5];
    if (!interactive)
        return (
            <span
                className={`rating-stars rating-stars--${size}`}
                aria-label={`${rating} out of 5 stars`}
            >
                {"★".repeat(rating)}
                {"☆".repeat(Math.max(0, 5 - rating))}
            </span>
        );
    return (
        <span
            className={`rating-stars rating-stars--${size} rating-stars--interactive`}
            role="radiogroup"
            aria-label="Rating"
        >
            {stars.map((star) => (
                <button
                    key={star}
                    type="button"
                    role="radio"
                    aria-checked={rating === star}
                    aria-label={`${star} star${star > 1 ? "s" : ""}`}
                    onClick={() => onChange(star === rating ? 0 : star)}
                >
                    {"★"}
                </button>
            ))}
        </span>
    );
}
