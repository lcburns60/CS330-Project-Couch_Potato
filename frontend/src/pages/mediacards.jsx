import React from "react";

export default function MediaCards({sectionTitle}) {
    return (
        <main>
            <section class="row">
                <h2 class="row__title">{sectionTitle}</h2>
                <ul class="card-row">
                    <li class="card"></li>
                    <li class="card"></li>
                    <li class="card"></li>
                    <li class="card"></li>
                    <li class="card"></li>
                </ul>
            </section>
        </main>
    );
}
