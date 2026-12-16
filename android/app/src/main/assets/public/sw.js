/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "82209c88cc3ea59695b03ff899056d79"
  }, {
    "url": "pwa-512x512.png",
    "revision": "e786bae73ba9f7458f46b027c506d7d2"
  }, {
    "url": "pwa-192x192.png",
    "revision": "6c02035f1ee26a9e28d2bb35e114ed37"
  }, {
    "url": "index.html",
    "revision": "3979121a98481aca14382912184a357a"
  }, {
    "url": "icon.svg",
    "revision": "896e77a534244f97455e2399350c71bc"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "9cac281227b7217668ef888f439b6263"
  }, {
    "url": "src/assets/images/reservoir_water_texture_1797097099435.jpg",
    "revision": "81b689c7b98a386ca5b2265b261fd192"
  }, {
    "url": "src/assets/images/night_sky_nebula_1797149171224.jpg",
    "revision": "e4bb34a34dd73946b78c224ee81d1d97"
  }, {
    "url": "src/assets/images/logung_race_app_icon_1797164561610.jpg",
    "revision": "16c1ae90247c00bd20e7405f58fb8e75"
  }, {
    "url": "src/assets/images/hillside_grass_texture_1797097120876.jpg",
    "revision": "2cc48834e5bfb6626483d11b1296b50b"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/reservoir_water_texture_1797097099435-BS6V8v0k.jpg",
    "revision": null
  }, {
    "url": "assets/index-DajIQ70b.css",
    "revision": null
  }, {
    "url": "assets/index-Cxyw3l9y.js",
    "revision": null
  }, {
    "url": "assets/hillside_grass_texture_1797097120876-DqNz5wk_.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/pngtree-golden-trumpet-tree-or-tabebuia-chrysantha-dense-png-image_10383995_0eef2849.png",
    "revision": null
  }, {
    "url": "assets/aistudio/pngtree-a-3d-render-of-lush-green-banana-tree-with-transparent-background-png-image_19775172_ae1fc823.png",
    "revision": null
  }, {
    "url": "assets/aistudio/perahu-wisata-bendungan-logung-kudus-dilarang-beroperasi-oLtDvZ0goN_4afd4ea5.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/oak-tree-3d-model-9a7b392120_461ade4e.webp",
    "revision": null
  }, {
    "url": "assets/aistudio/images_d442d18d.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/images__1___8__fdb15e42.jpeg",
    "revision": null
  }, {
    "url": "assets/aistudio/images__1___7__f76134bd.jpeg",
    "revision": null
  }, {
    "url": "assets/aistudio/images__1__0aa02af0.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/images_1289123c.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/ilustrasi-langit_43_cd54ae5a.jpeg",
    "revision": null
  }, {
    "url": "assets/aistudio/e40jmh-jw-40-pk-thumbnail-20251109165046_c89f662f.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/WhatsApp_Image_2026-12-12_at_23.34.21_bd3fb36c.jpeg",
    "revision": null
  }, {
    "url": "assets/aistudio/WhatsApp_Image_2026-12-12_at_22.39.24_164acd31.jpeg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_2026-12-13-17-07-59-876_com.miui.gallery-edit_6e4fe92d.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Banana-plant-with-bananas-3D-Model_39ea33fc.webp",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "9cac281227b7217668ef888f439b6263"
  }, {
    "url": "icon.svg",
    "revision": "896e77a534244f97455e2399350c71bc"
  }, {
    "url": "pwa-192x192.png",
    "revision": "6c02035f1ee26a9e28d2bb35e114ed37"
  }, {
    "url": "pwa-512x512.png",
    "revision": "e786bae73ba9f7458f46b027c506d7d2"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "82209c88cc3ea59695b03ff899056d79"
  }, {
    "url": "manifest.webmanifest",
    "revision": "1ce889090b4f5b723ae8ab3a85fe951d"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//, /^\/ws/]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
