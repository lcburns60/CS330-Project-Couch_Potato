# Couch Potato Pages
This document lists all of the URL routes in our app. Please keep this up-to-date when new pages are added or plans change. For implementing these pages, use the UI mockups in Google Slides as reference.

## `/`
This is the "home" page that showcases some things that the user might want to watch. If they aren't logged in, instead redirect to `/sign-in`

## `/sign-in`
This page has a form for logging in, or creating an account if they're new.

## `/profile/username-here`
This is the profile for the user called `username-here`. It includes things such as their library, reviews they have posted, and suchlike. If a user happens to be looking at thier own profile, it contains controls for editing their profile info. Note that this is not the "account" page, that is for editing preferences and passwords.

## `/profile/username-here/library`
This is the "library" of the user `username-here`. It contains their favorates/bookmarks/saves.

## `/profile/username-here/reviews`
This is a list of all reviews from the user `username-here`. This information is on the profile page as well, but this page exists in case the user is a prolific writer with too many reviews to fit on thier page.

## `/account`
This page contains controls for user preferences and account management.

## `/search?q=search+term`
This is the search results for the query "search term". If no query string is provided, the URL would instead be `/search`.

## `/shows`
This page displays shows. Functionally, it is very similar to `/`, `/search`, `/movies/`.

## `/movies`
Same here, but for movies. All of the sub-resources apply.

## /shows/show-name
This is the detailed view for an individual show (or movie) (`/movies/show-name`) It contains as much revelevent data as we can pull from the DB/API. It also contains a few of the reviews, if any, and a link to view all reviews.

## /shows/show-name/reviews
Here lies a view of all reviews for a particular show. There is also a link to post a new one

## /shows/show-name/reviews/new
This is the form for posting a new review to the review board.
