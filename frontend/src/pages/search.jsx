import React from 'react';

export default function SearchPage() {
return (
<main>
<link rel="preconnect" href="https://fonts.gstatic.com" />
<link href="https://fonts.googleapis.com/css2?family=Spectral:ital,wght@0,400;0,500;1,400&display=swap" rel="stylesheet"/>
<svg width="0" height="0" aria-hidden="true" focusable="false">
<symbol id="icon-home" viewBox="0 0 24 24">
<path d="M12 2 1 12h3v10h6v-6h4v6h6V12h3z"/>
</symbol>
<symbol id="icon-person" viewBox="0 0 24 24">
<circle cx="12" cy="7" r="5"/>
<path d="M2 23c0-6 4.5-9 10-9s10 3 10 9z"/>
</symbol>
<symbol id="icon-bookmark" viewBox="0 0 24 24">
<circle cx="12" cy="12" r="12"/>
<path d="M8 5.5h8v13l-4-3.4-4 3.4z" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>
</symbol>
<symbol id="icon-search" viewBox="0 0 24 24">
<circle cx="10" cy="10" r="6.8" fill="none" stroke="currentColor" stroke-width="2.4"/>
<path d="M15 15l7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
</symbol>
<symbol id="icon-sliders" viewBox="0 0 24 24">
<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
<path d="M2 5h20M2 12h20M2 19h20"/>
<circle cx="7" cy="5" r="2.2" fill="#fff"/>
<circle cx="17" cy="12" r="2.2" fill="#fff"/>
<circle cx="10" cy="19" r="2.2" fill="#fff"/>
</g>
</symbol>
</svg>
<header class="site-header">
<div class="site-header__left">
<a class="logo" href="#" aria-label="Home">Logo</a>
<nav class="main-nav" aria-label="Main">
<ul>
<li>
<a class="nav-btn" href="#" aria-label="Home">
<svg class="icon" aria-hidden="true"><use href="#icon-home"/></svg>
</a>
</li>
<li>
<a class="nav-btn" href="#" aria-label="Profile">
<svg class="icon" aria-hidden="true"><use href="#icon-person"/></svg>
</a>
</li>
<li>
<a class="nav-btn nav-btn--circle" href="#" aria-label="Saved">
<svg class="icon" aria-hidden="true"><use href="#icon-bookmark"/></svg>
</a>
</li>
<li>
<a class="nav-btn" href="#" aria-label="Search" aria-current="page">
<svg class="icon" aria-hidden="true"><use href="#icon-search"/></svg>
</a>
</li>
</ul>
</nav>
</div>
<a class="profile-icon" href="#" aria-label="Account">Icon</a>
</header>
<section class="search-panel" aria-label="Search">
<button class="search-btn" type="button" aria-label="Search">
<svg class="icon" aria-hidden="true"><use href="#icon-search"/></svg>
</button>
<input class="search-input" type="search" name="q" placeholder="" aria-label="Search titles"/>
<button class="filter-btn" type="button" aria-label="Filters">
<svg class="icon" aria-hidden="true"><use href="#icon-sliders"/></svg>
</button>
<div class="category-tabs" role="group" aria-label="Categories">
<button type="button" aria-pressed="false">Movies</button>
<button type="button" aria-pressed="false">TV</button>
<button type="button" aria-pressed="false">Streaming Services</button>
<button type="button" aria-pressed="false">New &amp; Popular</button>
<button type="button" aria-pressed="false">Comedy</button>
<button type="button" aria-pressed="false">Horror</button>
</div>
<div class="recent">
<span class="recent__label">Recent Searches:</span>
<ul class="recent-list">
</ul>
</div>
</section>
<div class="content">
<section class="row" aria-labelledby="top-searches-title">
<h2 class="row__title" id="top-searches-title">Top Searches</h2>
<ul class="card-row">
<li class="card"></li>
<li class="card"></li>
<li class="card"></li>
<li class="card"></li>
<li class="card"></li>
</ul>
</section><section class="row" aria-labelledby="next-watch-title">
<h2 class="row__title" id="next-watch-title">Your Next Watch</h2>
<ul class="card-row">
<li class="card"></li>
<li class="card"></li>
<li class="card"></li>
<li class="card"></li>
<li class="card"></li>
</ul>
</section>
</div>
</main>
);
}
