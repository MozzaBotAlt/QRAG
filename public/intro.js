const introPage = document.querySelector("main.intro");
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (introPage) {
    if (prefersReducedMotion) {
        window.location.replace("index.html");
    } else {
        introPage.addEventListener("animationend", (event) => {
            if (event.target === introPage && event.animationName === "intro-exit") {
                window.location.replace("index.html");
            }
        }, { once: true });
    }
} else {
    const intro = document.createElement("main");
    intro.className = "intro";
    intro.setAttribute("aria-hidden", "true");
    intro.innerHTML = '<div class="intro-brand"><span class="brand-mark">M</span><span class="brand-name">MozzaBot</span></div>';
    document.body.prepend(intro);

    if (prefersReducedMotion) {
        intro.remove();
    } else {
        intro.addEventListener("animationend", (event) => {
            if (event.target === intro && event.animationName === "intro-exit") intro.remove();
        }, { once: true });
        window.setTimeout(() => intro.remove(), 2200);
    }
}
