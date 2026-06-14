import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.14.0';
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.module.js';

// Configuration for Transformers.js
env.allowLocalModels = false;
env.useBrowserCache = true;

// DOM Elements
const themeToggleBtn = document.getElementById('theme-toggle');
const themeIconLight = document.getElementById('theme-icon-light');
const themeIconDark = document.getElementById('theme-icon-dark');
const htmlEl = document.documentElement;

const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const viewUpload = document.getElementById('view-upload');
const viewPreview = document.getElementById('view-preview');
const viewResults = document.getElementById('view-results');
const previewImage = document.getElementById('preview-image');
const btnCancelUpload = document.getElementById('btn-cancel-upload');
const btnGenerate = document.getElementById('btn-generate');
const processingStatus = document.getElementById('processing-status');
const processingText = document.getElementById('processing-text');
const progressBar = document.getElementById('progress-bar');
const btnReset = document.getElementById('btn-reset');

const resultOriginal = document.getElementById('result-original');
const resultDepthmap = document.getElementById('result-depthmap');
const container3D = document.getElementById('3d-container');

// State
let originalImageFile = null;
let originalImageUrl = null;
let depthMapUrl = null;
let depthEstimator = null;
let isProcessing = false;

// Theme Handling
function initTheme() {
    if (localStorage.theme === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        htmlEl.classList.add('dark');
        themeIconDark.classList.add('hidden');
        themeIconLight.classList.remove('hidden');
    } else {
        htmlEl.classList.remove('dark');
        themeIconLight.classList.add('hidden');
        themeIconDark.classList.remove('hidden');
    }
}

themeToggleBtn.addEventListener('click', () => {
    htmlEl.classList.toggle('dark');
    const isDark = htmlEl.classList.contains('dark');
    localStorage.theme = isDark ? 'dark' : 'light';
    
    if (isDark) {
        themeIconDark.classList.add('hidden');
        themeIconLight.classList.remove('hidden');
    } else {
        themeIconLight.classList.add('hidden');
        themeIconDark.classList.remove('hidden');
    }
});

// Notifications
function showNotification(message, type = 'success') {
    const container = document.getElementById('notification-container');
    const notif = document.createElement('div');
    const bgClass = type === 'success' ? 'bg-green-500' : (type === 'error' ? 'bg-red-500' : 'bg-primary');
    
    notif.className = `${bgClass} text-white px-6 py-3 rounded-xl shadow-lg transform transition-all duration-300 translate-y-[-20px] opacity-0 flex items-center gap-2`;
    notif.innerHTML = `
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
        <span class="text-sm font-medium">${message}</span>
    `;
    
    container.appendChild(notif);
    
    // Animate in
    requestAnimationFrame(() => {
        notif.classList.remove('translate-y-[-20px]', 'opacity-0');
        notif.classList.add('translate-y-0', 'opacity-100');
    });
    
    // Remove after 3 seconds
    setTimeout(() => {
        notif.classList.remove('translate-y-0', 'opacity-100');
        notif.classList.add('translate-y-[-20px]', 'opacity-0');
        setTimeout(() => notif.remove(), 300);
    }, 3000);
}

// File Upload Handling
function handleFileSelect(file) {
    if (!file || !file.type.startsWith('image/')) {
        showNotification('Please select a valid image file', 'error');
        return;
    }
    
    originalImageFile = file;
    originalImageUrl = URL.createObjectURL(file);
    
    previewImage.src = originalImageUrl;
    
    // Switch Views
    viewUpload.classList.add('hidden');
    viewPreview.classList.remove('hidden');
    viewPreview.style.display = 'flex';
}

fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        handleFileSelect(e.target.files[0]);
    }
});

// Drag & Drop
['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, preventDefaults, false);
});

function preventDefaults(e) {
    e.preventDefault();
    e.stopPropagation();
}

['dragenter', 'dragover'].forEach(eventName => {
    dropZone.addEventListener(eventName, () => {
        dropZone.classList.add('border-primary', 'bg-primary/5');
    }, false);
});

['dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, () => {
        dropZone.classList.remove('border-primary', 'bg-primary/5');
    }, false);
});

dropZone.addEventListener('drop', (e) => {
    let dt = e.dataTransfer;
    let files = dt.files;
    if (files.length > 0) {
        handleFileSelect(files[0]);
    }
});

btnCancelUpload.addEventListener('click', () => {
    originalImageFile = null;
    if (originalImageUrl) URL.revokeObjectURL(originalImageUrl);
    originalImageUrl = null;
    
    fileInput.value = '';
    viewPreview.classList.add('hidden');
    viewUpload.classList.remove('hidden');
    
    // Reset processing state
    processingStatus.classList.add('hidden');
    btnGenerate.classList.remove('hidden');
    progressBar.style.width = '0%';
});

btnReset.addEventListener('click', () => {
    btnCancelUpload.click();
    viewResults.classList.add('hidden');
    viewUpload.classList.remove('hidden');
    
    // Cleanup 3D
    container3D.innerHTML = '<div id="viewer-hint" class="absolute bottom-4 left-0 right-0 text-center text-white/70 text-xs pointer-events-none drop-shadow-md z-10">Hover / Drag to interact</div>';
    if (depthMapUrl) URL.revokeObjectURL(depthMapUrl);
});

// AI Processing
async function initModel() {
    if (depthEstimator) return true;
    
    try {
        processingText.innerText = 'Loading Depth Estimation Model (first time may take longer)...';
        depthEstimator = await pipeline('depth-estimation', 'Xenova/depth-anything-small-hf', {
            progress_callback: (x) => {
                if (x.status === 'progress') {
                    progressBar.style.width = `${x.progress}%`;
                }
            }
        });
        return true;
    } catch (error) {
        console.error("Model loading error:", error);
        showNotification('Failed to load AI model. Check console.', 'error');
        return false;
    }
}

btnGenerate.addEventListener('click', async () => {
    if (isProcessing || !originalImageUrl) return;
    
    isProcessing = true;
    btnGenerate.classList.add('hidden');
    processingStatus.classList.remove('hidden');
    processingStatus.classList.add('flex');
    progressBar.style.width = '0%';
    
    // Step 1: Init Model
    const modelReady = await initModel();
    if (!modelReady) {
        resetProcessing();
        return;
    }
    
    // Step 2: Process Image
    try {
        processingText.innerText = 'Generating Depth Map...';
        progressBar.style.width = '50%';
        
        // Use an Image element to get natural width/height for resizing if needed, but pipeline handles url
        const output = await depthEstimator(originalImageUrl);
        progressBar.style.width = '90%';
        
        // Output contains depth (Float32Array) and image (RawImage)
        // Convert to visual image
        const depthImage = output.depth;
        
        // Create canvas to draw the depth map
        const canvas = document.createElement('canvas');
        canvas.width = depthImage.width;
        canvas.height = depthImage.height;
        const ctx = canvas.getContext('2d');
        
        // Create ImageData
        const imgData = ctx.createImageData(depthImage.width, depthImage.height);
        
        // Find min and max for normalization
        let min = Infinity, max = -Infinity;
        for (let i = 0; i < depthImage.data.length; ++i) {
            let val = depthImage.data[i];
            if (val < min) min = val;
            if (val > max) max = val;
        }
        
        // Map depth values to 0-255 grayscale
        const range = max - min;
        for (let i = 0; i < depthImage.data.length; ++i) {
            let normalized = (depthImage.data[i] - min) / range;
            let val = Math.floor(normalized * 255);
            // Invert if needed depending on model output (usually closer is lighter)
            // Xenova/depth-anything usually has closer = higher values
            
            let idx = i * 4;
            imgData.data[idx] = val;     // R
            imgData.data[idx+1] = val;   // G
            imgData.data[idx+2] = val;   // B
            imgData.data[idx+3] = 255;   // Alpha
        }
        
        ctx.putImageData(imgData, 0, 0);
        
        canvas.toBlob((blob) => {
            depthMapUrl = URL.createObjectURL(blob);
            showResults();
        });
        
    } catch (error) {
        console.error("Inference error:", error);
        showNotification('Failed to process image.', 'error');
        resetProcessing();
    }
});

function resetProcessing() {
    isProcessing = false;
    btnGenerate.classList.remove('hidden');
    processingStatus.classList.add('hidden');
    processingStatus.classList.remove('flex');
}

function showResults() {
    progressBar.style.width = '100%';
    processingText.innerText = 'Rendering 3D View...';
    
    setTimeout(() => {
        viewPreview.classList.add('hidden');
        viewResults.classList.remove('hidden');
        viewResults.classList.add('flex');
        
        resultOriginal.src = originalImageUrl;
        resultDepthmap.src = depthMapUrl;
        
        init3DViewer(originalImageUrl, depthMapUrl);
        resetProcessing();
        showNotification('3D conversion complete!', 'success');
        
        // Add to history visually
        addToHistory(originalImageUrl);
    }, 500);
}

// 3D Rendering (Three.js)
let scene, camera, renderer, planeMesh;

function init3DViewer(imgUrl, depthUrl) {
    // Clear container
    const hint = document.getElementById('viewer-hint');
    container3D.innerHTML = '';
    container3D.appendChild(hint);
    
    const width = container3D.clientWidth;
    const height = container3D.clientHeight;
    
    scene = new THREE.Scene();
    
    // Orthographic camera for flat looking image that distorts
    camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.z = 1.2;
    
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(window.devicePixelRatio);
    container3D.appendChild(renderer.domElement);
    
    const textureLoader = new THREE.TextureLoader();
    
    Promise.all([
        new Promise(resolve => textureLoader.load(imgUrl, resolve)),
        new Promise(resolve => textureLoader.load(depthUrl, resolve))
    ]).then(([colorTex, depthTex]) => {
        // Adjust plane aspect ratio to match image
        const imgAspect = colorTex.image.width / colorTex.image.height;
        let pWidth = 1;
        let pHeight = 1;
        
        if (imgAspect > 1) {
            pHeight = 1 / imgAspect;
        } else {
            pWidth = imgAspect;
        }
        
        // Increase segments for smoother displacement
        const geometry = new THREE.PlaneGeometry(pWidth, pHeight, 256, 256);
        
        const material = new THREE.ShaderMaterial({
            uniforms: {
                colorTexture: { value: colorTex },
                depthTexture: { value: depthTex },
                mouse: { value: new THREE.Vector2(0, 0) },
                displacementScale: { value: 0.1 } // Intensity of parallax
            },
            vertexShader: `
                uniform sampler2D depthTexture;
                uniform vec2 mouse;
                uniform float displacementScale;
                varying vec2 vUv;
                
                void main() {
                    vUv = uv;
                    // Get depth value (0.0 to 1.0)
                    float depth = texture2D(depthTexture, uv).r;
                    
                    // Displace position based on depth and mouse interaction
                    vec3 newPosition = position;
                    
                    // Simple parallax calculation
                    // Objects closer (higher depth) move more
                    newPosition.x += mouse.x * depth * displacementScale;
                    newPosition.y += mouse.y * depth * displacementScale;
                    
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(newPosition, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D colorTexture;
                varying vec2 vUv;
                
                void main() {
                    gl_FragColor = texture2D(colorTexture, vUv);
                }
            `
        });
        
        planeMesh = new THREE.Mesh(geometry, material);
        scene.add(planeMesh);
        
        animate();
    });
    
    // Mouse Interaction
    let targetMouse = new THREE.Vector2(0, 0);
    let currentMouse = new THREE.Vector2(0, 0);
    
    container3D.addEventListener('mousemove', (e) => {
        const rect = container3D.getBoundingClientRect();
        // Normalize mouse to -1 to 1
        const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        
        targetMouse.x = x * 0.5; // Limit max movement
        targetMouse.y = y * 0.5;
    });
    
    container3D.addEventListener('mouseleave', () => {
        targetMouse.x = 0;
        targetMouse.y = 0;
    });
    
    // Resize handler
    window.addEventListener('resize', () => {
        if (!container3D) return;
        const w = container3D.clientWidth;
        const h = container3D.clientHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
    });
    
    function animate() {
        requestAnimationFrame(animate);
        
        if (planeMesh) {
            // Smooth lerp mouse position for fluid animation
            currentMouse.lerp(targetMouse, 0.05);
            planeMesh.material.uniforms.mouse.value = currentMouse;
        }
        
        renderer.render(scene, camera);
    }
}

// Download Handlers
document.getElementById('btn-download-depth').addEventListener('click', () => {
    if (!depthMapUrl) return;
    const a = document.createElement('a');
    a.href = depthMapUrl;
    a.download = 'depth-map.png';
    a.click();
});

document.getElementById('btn-download-3d').addEventListener('click', () => {
    if (!renderer) return;
    // Render current frame then export
    renderer.render(scene, camera);
    const dataURL = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataURL;
    a.download = '3d-view-snapshot.png';
    a.click();
});

document.getElementById('btn-share').addEventListener('click', () => {
    if (navigator.share) {
        navigator.share({
            title: 'DepthVision AI - 3D Conversion',
            text: 'Check out my 3D conversion generated with DepthVision AI!',
            url: window.location.href
        }).catch(console.error);
    } else {
        showNotification('Web Share API not supported in your browser.', 'error');
    }
});

// Simple History UI
function addToHistory(url) {
    const historySection = document.getElementById('history-section');
    const container = document.getElementById('history-container');
    
    historySection.classList.remove('hidden');
    
    const img = document.createElement('img');
    img.src = url;
    img.className = 'w-16 h-16 object-cover rounded-lg border-2 border-transparent hover:border-primary cursor-pointer transition-colors flex-shrink-0';
    img.onclick = () => {
        fetch(url).then(res => res.blob()).then(blob => {
            handleFileSelect(new File([blob], 'history-image.jpg', { type: 'image/jpeg' }));
        });
    };
    
    container.insertBefore(img, container.firstChild);
}

// Init
initTheme();
