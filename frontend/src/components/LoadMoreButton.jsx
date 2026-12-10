/**
 * LoadMoreButton.jsx
 *
 * Provides a reusable button for loading additional content, such as
 * paginated discovery results and saved media.
 *
 * Standardizes button styling while allowing parent components to
 * customize its content, appearance, and interaction behavior.
 *
 * Public component: LoadMoreButton.
 */

import "./LoadMoreButton.css";

/**
 * Renders a standardized button for requesting additional content.
 *
 * Additional button properties, such as onClick, disabled, and
 * accessibility attributes, are forwarded to the underlying button.
 * The button type is explicitly set to prevent form submission.
 *
 * @param {Object} props - Component configuration and button attributes.
 * @param {React.ReactNode} [props.children="Load More"] - Button content.
 * @param {string} [props.className=""] - Additional CSS classes.
 * @returns {JSX.Element} A styled load-more button.
 */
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