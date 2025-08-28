/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import { GoogleGenAI, Type } from "https://esm.sh/@google/genai@^1.15.0";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY! });

const trickContainer = document.getElementById('trick-container') as HTMLElement;
const moreTricksBtn = document.getElementById('more-tricks-btn') as HTMLButtonElement;
const buttonContainer = document.getElementById('button-container') as HTMLElement;
const loaderContainer = document.getElementById('loader-container') as HTMLElement;
const errorContainer = document.getElementById('error-container') as HTMLElement;
const loaderText = document.getElementById('loader-text') as HTMLParagraphElement;

const CACHE_KEY = 'cachedTricksData';
const CACHE_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours

type Trick = {
    title: string;
    description: string;
    image: string;
};

async function generateTricks(count: number): Promise<Trick[]> {
    loaderContainer.classList.remove('hidden');
    loaderContainer.setAttribute('aria-hidden', 'false');
    errorContainer.classList.add('hidden');
    moreTricksBtn.disabled = true;
    moreTricksBtn.classList.add('opacity-50', 'cursor-not-allowed');

    try {
        // Step 1: Generate the text-based tricks
        loaderText.textContent = 'Generating new tricks...';
        const textPrompt = `Generate ${count} funny, sarcastic, and witty "tricks" to appear smart in meetings, inspired by the book '100 Tricks to Appear Smart in Meetings'. Each trick should have a short, catchy 'title' and a 'description' explaining the trick.`;
        
        const textResponse = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: textPrompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.ARRAY,
                    items: {
                        type: Type.OBJECT,
                        properties: {
                            title: {
                                type: Type.STRING,
                                description: "The catchy title of the trick."
                            },
                            description: {
                                type: Type.STRING,
                                description: "The witty description of the trick."
                            }
                        },
                        required: ["title", "description"]
                    }
                }
            }
        });

        const textTricks = JSON.parse(textResponse.text) as { title: string; description: string }[];

        // Step 2: Generate an image for each trick in parallel
        loaderText.textContent = 'Creating illustrations...';
        const imageGenerationPromises = textTricks.map(async (item) => {
             try {
                const imagePrompt = `A minimalist, symbolic, and witty illustration representing the concept: '${item.description}'. Simple, clean, corporate memo style. The illustration MUST NOT contain any text, words, or letters.`;
                const imageResponse = await ai.models.generateImages({
                    model: 'imagen-3.0-generate-002',
                    prompt: imagePrompt,
                    config: {
                      numberOfImages: 1,
                      outputMimeType: 'image/jpeg',
                      aspectRatio: '1:1',
                    },
                });
                const base64ImageBytes: string = imageResponse.generatedImages[0].image.imageBytes;
                const imageUrl = `data:image/jpeg;base64,${base64ImageBytes}`;
                return { title: item.title, description: item.description, image: imageUrl };
            } catch (imageError) {
                console.error(`Failed to generate image for trick: "${item.title}"`, imageError);
                return { title: item.title, description: item.description, image: '' }; // Provide a fallback
            }
        });

        return await Promise.all(imageGenerationPromises);

    } catch (error) {
        console.error("Error generating tricks:", error);
        errorContainer.classList.remove('hidden');
        const errorP = errorContainer.querySelector('p');
        if (errorP) {
            if (error instanceof Error) {
                errorP.textContent = `Oops! ${error.message}. Please try again.`;
            } else {
                 errorP.textContent = `An unknown error occurred: ${JSON.stringify(error)}. Please try again.`;
            }
        }
        return [];
    } finally {
        loaderContainer.classList.add('hidden');
        loaderContainer.setAttribute('aria-hidden', 'true');
        moreTricksBtn.disabled = false;
        moreTricksBtn.classList.remove('opacity-50', 'cursor-not-allowed');
    }
}

function loadTricksToUI(tricksToLoad: Trick[]) {
    tricksToLoad.forEach(item => {
        const card = document.createElement('div');
        card.className = 'thumbnail-card bg-gray-800 rounded-xl border border-gray-700 flex flex-col text-left card-enter overflow-hidden';
        
        const imageHtml = item.image
            ? `<img src="${item.image}" alt="Illustration for '${item.title}'" class="w-full aspect-square object-cover">`
            : '<div class="w-full aspect-square bg-gray-700 flex items-center justify-center p-4"><p class="text-sm text-gray-500">Illustration not available</p></div>';

        card.innerHTML = `
            ${imageHtml}
            <div class="p-4 flex-grow flex flex-col justify-start">
                <h3 class="text-white font-bold text-lg mb-2">
                    ${item.title}
                </h3>
                <p class="text-gray-400 font-normal text-base">
                    ${item.description}
                </p>
            </div>
        `;
        
        trickContainer.appendChild(card);
    });
}

async function handleMoreTricks() {
    const newTricks = await generateTricks(4); // Adjusted to better fit the 4-column layout
    if (newTricks.length > 0) {
        loadTricksToUI(newTricks);
    }
}

async function loadInitialTricks() {
    const cachedData = localStorage.getItem(CACHE_KEY);
    if (cachedData) {
        try {
            const { tricks, timestamp } = JSON.parse(cachedData);
            if (Date.now() - timestamp < CACHE_DURATION_MS) {
                console.log("Loading tricks from cache.");
                loadTricksToUI(tricks);
                return; // Exit if cache is valid and loaded
            } else {
                console.log("Cache is stale. Fetching new tricks.");
                localStorage.removeItem(CACHE_KEY);
            }
        } catch (e) {
            console.error("Failed to parse cache, fetching new tricks.", e);
            localStorage.removeItem(CACHE_KEY);
        }
    }

    // If cache is invalid, empty, or stale, generate new tricks
    const initialTricks = await generateTricks(8); 
    if (initialTricks.length > 0) {
        loadTricksToUI(initialTricks);
        // Cache the new tricks
        const cachePayload = {
            tricks: initialTricks,
            timestamp: Date.now()
        };
        localStorage.setItem(CACHE_KEY, JSON.stringify(cachePayload));
    } else {
        // Hide button if initial generation fails
        buttonContainer.classList.add('hidden');
    }
}

async function initializeApp() {
    // Basic check for essential elements
    if (!trickContainer || !moreTricksBtn || !buttonContainer || !loaderContainer || !errorContainer) {
        console.error("Initialization failed: One or more essential DOM elements are missing.");
        document.body.innerHTML = '<p class="text-red-500 text-center mt-10">Error: Application cannot start because of a missing element in HTML.</p>';
        return;
    }
    
    await loadInitialTricks();

    moreTricksBtn.addEventListener('click', handleMoreTricks);
}

window.addEventListener('DOMContentLoaded', async () => {
    // The service worker is essential for proxying API requests.
    if ('serviceWorker' in navigator) {
        try {
            // Construct an absolute URL for the service worker to avoid cross-origin issues.
            const swUrl = `${location.origin}/service-worker.js`;
            await navigator.serviceWorker.register(swUrl);
            await navigator.serviceWorker.ready;

            // On first load, the service worker activates but doesn't control the page yet.
            // A reload is the most reliable way to ensure it takes control.
            if (!navigator.serviceWorker.controller) {
                // Use a session flag to prevent an infinite reload loop.
                if (!sessionStorage.getItem('sw_reloaded')) {
                    console.log('Service Worker activated. Reloading to take control.');
                    sessionStorage.setItem('sw_reloaded', 'true');
                    window.location.reload();
                } else {
                    // Fallback if reload loop is detected.
                    console.error('Service Worker failed to take control after reload. Initializing app, but API calls may fail.');
                    sessionStorage.removeItem('sw_reloaded'); // Clean up for next attempt
                    await initializeApp();
                }
            } else {
                console.log('Service Worker is controlling the page. Initializing app.');
                sessionStorage.removeItem('sw_reloaded'); // Clean up flag on normal loads
                await initializeApp();
            }
        } catch (error) {
            console.error('Service Worker registration failed:', error);
            errorContainer.classList.remove('hidden');
            const errorP = errorContainer.querySelector('p');
            if (errorP) {
               errorP.textContent = 'Critical error: Could not initialize the application proxy. Please refresh the page.';
            }
        }
    } else {
        console.warn('Service Workers not supported in this browser.');
        errorContainer.classList.remove('hidden');
        const errorP = errorContainer.querySelector('p');
        if (errorP) {
           errorP.textContent = 'This browser is not supported. Please use a modern browser.';
        }
    }
});