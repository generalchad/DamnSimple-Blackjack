/** How long the loading sign takes to fade out. `index.html` holds the matching transition. */
export const LOADING_SIGN_FADE_MS = 320;

let pendingHide: ReturnType<typeof setTimeout> | null = null;

/** Fades the loading sign out. Does nothing if it has gone or is on its way out. */
export function hideLoadingSign(): void {
    const sign = document.getElementById("loadingIndicator");
    if (!sign || pendingHide !== null || sign.style.display === "none") {
        return;
    }
    sign.classList.add("is-leaving");
    // A timer, because transitionend never fires under reduced motion or in a hidden tab.
    pendingHide = setTimeout(() => {
        pendingHide = null;
        sign.style.display = "none";
        sign.classList.remove("is-leaving", "is-error");
    }, LOADING_SIGN_FADE_MS);
}

/** Puts the sign back up with its lights out, and `message` and a button that reloads the page under it. */
export function showLoadingError(message: string): void {
    const sign = document.getElementById("loadingIndicator");
    if (!sign) {
        return;
    }
    if (pendingHide !== null) {
        clearTimeout(pendingHide);
        pendingHide = null;
    }
    sign.classList.remove("is-leaving");
    sign.classList.add("is-error");
    sign.setAttribute("role", "alert");
    sign.style.display = "";
    const text = document.getElementById("loadingMessage");
    if (text) {
        text.textContent = message;
    }
    // A reload also brings in the new version, if an update removed the files this page was asking for.
    document.getElementById("loadingRetry")?.addEventListener("click", () => window.location.reload());
}
