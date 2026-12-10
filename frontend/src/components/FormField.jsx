/**
 * FormField.jsx
 *
 * Provides a reusable wrapper for labeled form inputs. Standardizes
 * form field layout and styling while maintaining an accessible
 * association between labels and their corresponding input elements.
 *
 * Public component: FormField.
 */

import "./FormField.css";

/**
 * Renders a form field containing a label and child elements.
 *
 * @param {Object} props - Component configuration.
 * @param {string} props.label - Text displayed above the form input.
 * @param {string} props.htmlFor - ID of the associated input element.
 * @param {React.ReactNode} props.children - Input or other form elements.
 * @param {string} [props.className=""] - Additional CSS classes for the label.
 * @returns {JSX.Element} A labeled form field.
 */
export function FormField({label, htmlFor, children, className = ""}) {
    return (
        <p className="form-field">
            <label className={`form-field ${className}`.trim()} htmlFor={htmlFor}>
                {label}
            </label>
            <br />
            {children}
        </p>
    );
}