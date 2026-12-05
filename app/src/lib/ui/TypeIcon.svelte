<script lang="ts">
  import { TYPES, type TypeKey } from '../laender/at';
  import Icon from './Icon.svelte';
  let { type }: { type: string } = $props();
  const t = $derived(TYPES[type as TypeKey] ?? TYPES.sonst);
</script>

<span class="tico" style="--c:{t.c}"><Icon name={t.i} /></span>
