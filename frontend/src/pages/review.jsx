import React from 'react';

export default function ReviewPage() {
  return (
  <main>
      <form>
          <h1>I watched... <cite>Title of the Show</cite></h1>
          <p><label for="review-title">Title your review</label><input id="review-title" type="text" name="review-title" required/></p>
          <p><input id="watched-date" type="date"/><label for="watched-date">Specify the date</label></p>
          <p><textarea id="review-body" name="review-body" required>Add a review</textarea></p>
          <p><label for="star-rating">Rating</label><input id="star-rating" type="range" min="1" max="5" name="star-rating" required/></p>
          <p><label for="review-tags">Tags</label><input type="text" id="review-tags" name="review-tags"/></p>
          <p><input id="does-contain-spoilers" type="checkbox" name="does-contain-spoilers"/><label for="does-contain-spoilers">Contains Spoilers</label></p>
          <p><button type="submit">Post review</button></p>
      </form>
  </main>

  );
}
