// @vitest-environment jsdom

import {afterEach, expect, test, vi} from "vitest";
import {
    render,
    screen,
    fireEvent,
    cleanup
} from "@testing-library/react";

import RatingStars from "../src/components/RatingStars";
import {FormField} from "../src/components/FormField";

afterEach(() => {
    cleanup();
});

test("Users can select and deselect a star rating", () => {
    const onChange = vi.fn();

    const {rerender} = render(
        <RatingStars
            rating={0}
            interactive={true}
            onChange={onChange}
        />
    );

    fireEvent.click(
        screen.getByRole("radio", {name: "4 stars"})
    );

    expect(onChange).toHaveBeenLastCalledWith(4);

    // Simulate the parent component updating the rating.
    rerender(
        <RatingStars
            rating={4}
            interactive={true}
            onChange={onChange}
        />
    );

    fireEvent.click(
        screen.getByRole("radio", {name: "4 stars"})
    );

    expect(onChange).toHaveBeenLastCalledWith(0);
});

test("Form fields associate labels with their inputs", () => {
    render(
        <FormField label="Email" htmlFor="email">
            <input id="email" type="email" />
        </FormField>
    );

    const input = screen.getByLabelText("Email");

    expect(input.id).toBe("email");
    expect(input.type).toBe("email");
});
