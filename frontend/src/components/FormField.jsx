import "./FormField.css";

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
