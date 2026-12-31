<script lang="ts">
	import { page } from '$app/state';
	import { setLanguage } from '$lib/i18n';

	let spanish = $derived(page.data.lang === 'es');
</script>

<!-- Each language is named in its own words, so it can be found from the other one. -->
<button type="button" class="btn btn-outline btn-sm" lang={spanish ? 'en' : 'es'} onclick={() => setLanguage(spanish ? 'en' : 'es')}>
	{spanish ? 'English' : 'Español'}
</button>
