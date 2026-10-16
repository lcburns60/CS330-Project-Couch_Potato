import React from 'react';

export default function ProfilePage() {
  return (
    <main>
        <h1>Profile of bobbyhill</h1>
        <img src="/img/bobbyhill.jpg" width="350" height="350" />
        <p><button type="button">Edit profile</button></p>
        <p><button type="button">Sign out</button></p>
        <p>About bobbyhill:<br/><span contentEditable>Hi my name is bobby hill i'm 11 years old and live in texas and i want to be a prop comic when i grow up</span></p>
        <p><a href="/profile/bobbyhill/library">bobbyhill's library</a></p>
        <p><a href="/account">Manage account</a></p>
        <h2>Bobby's Reviews</h2>
        <p>[Insert top-tier bobby content here]</p>
        <p><button type="button">Pen new review</button></p>
    </main>
  );
}
