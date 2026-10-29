export function FormField({label, htmlFor, children, className = ""}) {
    return (
        <label className={`form-field ${className}`.trim()} htmlFor={htmlFor}>
            <span>{label}</span>
            {children}
        </label>
    );
}

export function TextInput(props) {
    return <input {...props} />;
}

export function Textarea(props) {
    return <textarea {...props} />;
}
