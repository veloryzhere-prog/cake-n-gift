import { test,expect } from '@playwright/test';
test('unconfigured deployment renders real printed menu without backend calls',async({page})=>{
 const unexpected=[];page.on('request',req=>{if(/supabase\.co|example\.invalid/.test(req.url()))unexpected.push(req.url());});
 await page.goto('/');
 await expect(page.getByRole('heading',{name:/Good food.*Great moods/i})).toBeVisible();
 await expect(page.getByRole('status')).toContainText('Online ordering is being set up');
 await expect(page.getByRole('heading',{name:'Classic Pizza',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Pizza',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Classic Pizza',exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Call bakery',exact:true})).toHaveAttribute('href','tel:+918252198090');
 expect(unexpected).toEqual([]);
 await page.goto('/admin/login');
 await expect(page.getByRole('status')).toContainText('Online ordering is being set up');
});
