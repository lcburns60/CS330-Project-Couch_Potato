import {useState} from "react";
import {useSearchParams} from "react-router-dom";

import {FormField, TextInput, Textarea} from "../components/FormField";
import RatingStars from "../components/RatingStars";
import {saveReview} from "../utils/reviews";

import "./review.css";

export default function ReviewPage() {
    const [params] = useSearchParams();
    const showTitle = params.get("title") || "Title of the Show";
    const posterUrl = params.get("poster");
    const mediaType = params.get("mediaType");
    const mediaId = params.get("mediaId");
    const [submitting, setSubmitting] = useState(false);

    const [form, setForm] = useState({
        title: "",
        body: "",
        tags: "",
        date: "",
        rating: 0,
        spoilers: false,
        specifyDate: false
    });
    const [saved, setSaved] = useState(false);
    const update = (key) => (event) =>
        setForm({
            ...form,
            [key]: event.target.type === "checkbox" ? event.target.checked : event.target.value
        });
    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting) return;
        if (form.rating < 1) {
            setSaved("Please choose a star rating.");
            return;
        }
        setSubmitting(true);
        setSaved(false);
        try {
            await saveReview({
                mediaType,
                mediaId,
                mediaTitle: showTitle,
                title: form.title,
                rating: form.rating,
                text: form.body,
                tags: form.tags
                    .split(",")
                    .map((tag) => tag.trim())
                    .filter(Boolean),
                date: form.specifyDate ? form.date : null,
                spoilers: form.spoilers
            });
            setSaved(true);
        } catch (error) {
            setSaved(error.message);
        } finally {
            setSubmitting(false);
        }
    }
    return (
        <main className="review-page">
            <form onSubmit={handleSubmit}>
                <div
                    className="poster"
                    style={
                        posterUrl 
                            ? {background: `center / contain no-repeat url("${posterUrl}")`} 
                            : undefined
                    }
                >
                    {!posterUrl && "Poster"}
                </div>
                <div className="fields">
                    <h1>
                        <em>I watched{/*...*/}</em> <cite>{showTitle}</cite>
                    </h1>
                    <FormField className="row" label="Title your review:" htmlFor="review-title">
                        <TextInput
                            id="review-title"
                            required
                            value={form.title}
                            onChange={update("title")}
                        />
                    </FormField>
                    <p className="row indent">
                        <input
                            id="specify-date"
                            type="checkbox"
                            checked={form.specifyDate}
                            onChange={update("specifyDate")}
                        />
                        <label htmlFor="specify-date">Specify the date</label>
                        {form.specifyDate && (
                            <input type="date" value={form.date} onChange={update("date")} />
                        )}
                    </p>
                    <div className="review-box">
                        <Textarea
                            id="review-body"
                            placeholder="Add a review"
                            required
                            value={form.body}
                            onChange={update("body")}
                        />
                    </div>
                </div>
                <div className="side">
                    <FormField className="row" label="Tags:" htmlFor="review-tags">
                        <TextInput
                            id="review-tags"
                            className="tags-input"
                            placeholder="e.g. Netflix"
                            value={form.tags}
                            onChange={update("tags")}
                        />
                    </FormField>
                    <p className="row indent-small">
                        <input
                            id="does-contain-spoilers"
                            type="checkbox"
                            checked={form.spoilers}
                            onChange={update("spoilers")}
                        />
                        <label htmlFor="does-contain-spoilers">Contains Spoilers</label>
                    </p>
                    <button type="submit" disabled={submitting}>
                        {submitting ? "Posting..." : "Post review"}
                    </button>
                    {saved && (
                        <p className="saved" role="status">
                            {saved === true ? "Review saved!" : saved}
                        </p>
                    )}
                </div>
                <div className="rating">
                    <span className="label">Rating:</span>
                    <RatingStars
                        rating={form.rating}
                        interactive
                        onChange={(rating) => setForm({...form, rating})}
                    />
                </div>
            </form>
        </main>
    );
}
