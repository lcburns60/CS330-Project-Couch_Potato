import "./LoadMoreButton.css";

export default function LoadMoreButton({
    children = "Load More",
    className = "",
    ...props
}) {
    return (
        <button
            {...props}
            type="button"
            className={`media-load-more ${className}`.trim()}
        >
            {children}
        </button>
    );
}