<script lang="ts">
  let { name, cls = '' }: { name: string; cls?: string } = $props();
</script>

<svg class="ic {cls}" aria-hidden="true"><use href="#i-{name}" /></svg>
