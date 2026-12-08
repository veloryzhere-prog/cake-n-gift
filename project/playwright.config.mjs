import { defineConfig } from '@playwright/test';
export default defineConfig({
 testDir:'./browser-tests', testIgnore:'**/unconfigured.spec.mjs', timeout:45000, expect:{timeout:12000}, workers:1, retries:0,
 reporter:[['list'],['html',{open:'never'}]],
 use:{baseURL:'http://127.0.0.1:4173',browserName:'chromium',trace:'retain-on-failure',screenshot:'only-on-failure',serviceWorkers:'block',reducedMotion:'reduce'},
 webServer:{command:'npm run preview -- --host 127.0.0.1 --port 4173',url:'http://127.0.0.1:4173',timeout:60000,reuseExistingServer:false}
});
