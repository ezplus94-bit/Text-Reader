// --- Elements ---
const redSlider = document.getElementById('red');
const greenSlider = document.getElementById('green');
const blueSlider = document.getElementById('blue');
const hexOutput = document.getElementById('hex-output');
const rgbOutput = document.getElementById('rgb-output');

const wordDisplay = document.getElementById('word-display');
const speedSlider = document.getElementById('speed');
const speedOutput = document.getElementById('speed-output');
const toggleBtn = document.getElementById('toggle-reader');

// --- 1. Background Color Logic ---
function updateColor() {
    const r = redSlider.value;
    const g = greenSlider.value;
    const b = blueSlider.value;

    const rgbString = `rgb(${r}, ${g}, ${b})`;
    
    // CORRECTION: Update the background of the entire page
    document.body.style.backgroundColor = rgbString;

    // Convert to Hex for display
    const hexString = `#${Number(r).toString(16).padStart(2, '0')}${Number(g).toString(16).padStart(2, '0')}${Number(b).toString(16).padStart(2, '0')}`;
    
    // Update text labels
    rgbOutput.textContent = rgbString;
    hexOutput.textContent = hexString.toUpperCase();
}

[redSlider, greenSlider, blueSlider].forEach(slider => {
    slider.addEventListener('input', updateColor);
});

// --- 2. Word Reader Logic ---
// We embed the text file directly into the JS for browser compatibility 
const textContent = `1. Call me Ishmael. Herman Melville, Moby-Dick (1851)
2. It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife. Jane Austen, Pride and Prejudice (1813)
3. A screaming comes across the sky. Thomas Pynchon, Gravity's Rainbow (1973)
4. Many years later, as he faced the firing squad, Colonel Aureliano Buendía was to remember that distant afternoon when his father took him to discover ice. Gabriel García Márquez, One Hundred Years of Solitude (1967; trans. Gregory Rabassa)
5. Lolita, light of my life, fire of my loins. Vladimir Nabokov, Lolita (1955)
6. Happy families are all alike; every unhappy family is unhappy in its own way. Leo Tolstoy, Anna Karenina (1877; trans. Constance Garnett)
7. riverrun, past Eve and Adam's, from swerve of shore to bend of bay, brings us by a commodius vicus of recirculation back to Howth Castle and Environs. James Joyce, Finnegans Wake (1939)
8. It was a bright cold day in April, and the clocks were striking thirteen. George Orwell, 1984 (1949)
9. It was the best of times, it was the worst of times, it was the age of wisdom, it was the age of foolishness, it was the epoch of belief, it was the epoch of incredulity, it was the season of Light, it was the season of Darkness, it was the spring of hope, it was the winter of despair. Charles Dickens, A Tale of Two Cities (1859)
10. I am an invisible man. Ralph Ellison, Invisible Man (1952)`;

// Clean up whitespace and split into an array of words
const wordsArray = textContent.replace(/\n/g, ' ').split(/\s+/).filter(word => word.length > 0);

let currentWordIndex = 0;
let readerInterval = null;
let isPlaying = false;

function displayNextWord() {
    if (currentWordIndex >= wordsArray.length) {
        currentWordIndex = 0; // Loop back to the beginning when finished
    }
    wordDisplay.textContent = wordsArray[currentWordIndex];
    currentWordIndex++;
}

function startReader() {
    if (readerInterval) clearInterval(readerInterval);
    
    const wordsPerSecond = parseInt(speedSlider.value, 10);
    const millisecondsPerWord = 1000 / wordsPerSecond;
    
    readerInterval = setInterval(displayNextWord, millisecondsPerWord);
}

function stopReader() {
    if (readerInterval) {
        clearInterval(readerInterval);
        readerInterval = null;
    }
}

// Handle Speed Slider Changes
speedSlider.addEventListener('input', (e) => {
    speedOutput.textContent = e.target.value;
    // If it's already playing, update the speed in real-time
    if (isPlaying) {
        startReader();
    }
});

// Handle Play/Pause Button
toggleBtn.addEventListener('click', () => {
    isPlaying = !isPlaying;
    if (isPlaying) {
        toggleBtn.textContent = "Stop Reader";
        startReader();
    } else {
        toggleBtn.textContent = "Start Reader";
        stopReader();
    }
});

// Initialize color on load
updateColor();