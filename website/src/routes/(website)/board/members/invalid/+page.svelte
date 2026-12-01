<script>
    import { enhance } from "$app/forms";
    import { Button, Heading } from "flowbite-svelte";

    let { data, form } = $props();

    /** Mitgliedsnummer, deren Versand gerade laeuft */
    let sending = $state(/** @type {number | null} */ (null));

    const TYPE_LABEL = { CONSUMPTION: "Verbrauch", GENERATION: "Erzeugung" };
    /** @param {string | null} type */
    const typeLabel = (type) => TYPE_LABEL[/** @type {keyof typeof TYPE_LABEL} */ (type)] ?? "Zählpunkt";

    /** @param {string | null} isoDate JJJJ-MM-TT */
    const formatDate = (isoDate) => {
        if (!isoDate) return "unbekannt";
        const [y, m, d] = isoDate.split("-");
        return `${d}.${m}.${y}`;
    };
    /** @param {string} iso */
    const formatDateTime = (iso) =>
        new Date(iso).toLocaleString("de-AT", { timeZone: "Europe/Vienna", dateStyle: "medium", timeStyle: "short" });

    const notParticipating = $derived(data.members.filter((m) => !m.hasActivePoint));
    const furtherPoint = $derived(data.members.filter((m) => m.hasActivePoint));
</script>

<svelte:head>
    <title>ISCHLSTROM - Abgelehnte Zählpunkte</title>
</svelte:head>

{#snippet memberList(/** @type {typeof data.members} */ members)}
    <ul class="mb-8 divide-y divide-gray-200 dark:divide-gray-700">
        {#each members as member (member.memberNumber)}
            <li class="py-4">
                <div class="flex flex-wrap items-start justify-between gap-3">
                    <div class="text-sm text-gray-800 dark:text-gray-200">
                        <p class="font-semibold">
                            Nr. {member.memberNumber} {member.name}
                            <span class="font-normal text-gray-600 dark:text-gray-400">, Beitritt {formatDate(member.memberSince)}</span>
                        </p>
                        <p class="text-gray-600 dark:text-gray-400">{member.email || "keine E-Mail-Adresse hinterlegt"}</p>
                        <ul class="mt-1 font-mono">
                            {#each member.points as point}
                                <li>{typeLabel(point.type)}: {point.identifier}</li>
                            {/each}
                        </ul>
                        {#if member.noticeSentAt}
                            <p class="mt-1 text-green-700 dark:text-green-400">
                                Angeschrieben am {formatDateTime(member.noticeSentAt)}{member.allNotified ? "" : " (seither ist ein Zählpunkt dazugekommen)"}
                            </p>
                        {:else}
                            <p class="mt-1 text-amber-700 dark:text-amber-400">Noch nicht angeschrieben</p>
                        {/if}
                        {#if form?.memberNumber === member.memberNumber}
                            {#if form?.sent}
                                <p class="mt-1 font-semibold text-green-700 dark:text-green-400">Anschreiben verschickt, Kopie an info@ischlstrom.org.</p>
                            {:else if form?.error}
                                <p class="mt-1 font-semibold text-red-700 dark:text-red-400">{form.error}</p>
                            {/if}
                        {/if}
                    </div>
                    <form
                        method="POST"
                        action="?/send"
                        use:enhance={({ cancel }) => {
                            const question = member.noticeSentAt
                                ? `Nr. ${member.memberNumber} ${member.name} wurde schon angeschrieben. Noch einmal senden?`
                                : `Anschreiben an Nr. ${member.memberNumber} ${member.name} senden?`;
                            if (!confirm(question)) {
                                cancel();
                                return;
                            }
                            sending = member.memberNumber;
                            return async ({ update }) => {
                                await update();
                                sending = null;
                            };
                        }}
                    >
                        <input type="hidden" name="memberNumber" value={member.memberNumber} />
                        <Button
                            type="submit"
                            size="sm"
                            color={member.noticeSentAt ? "alternative" : "primary"}
                            disabled={!member.email || sending !== null}
                        >
                            {sending === member.memberNumber ? "Sendet ..." : member.noticeSentAt ? "Erneut senden" : "Anschreiben senden"}
                        </Button>
                    </form>
                </div>
                <details class="mt-2 text-sm">
                    <summary class="cursor-pointer text-gray-600 dark:text-gray-400">Vorschau: {member.subject}</summary>
                    <pre class="mt-2 whitespace-pre-wrap rounded-lg bg-gray-50 p-3 font-sans text-gray-800 dark:bg-gray-800 dark:text-gray-200">{member.preview}</pre>
                </details>
            </li>
        {/each}
    </ul>
{/snippet}

<div class="px-4 mt-4 max-w-4xl mx-auto">
    <Heading tag="h4" class="mb-2">Abgelehnte Zählpunkte</Heading>

    <p class="mb-2 text-sm text-gray-700 dark:text-gray-300">
        Zählpunkte, deren Anmeldung der Netzbetreiber zurückgewiesen hat (Status INVALID in EEG-Faktura).
        Das Anschreiben bittet das Mitglied um die richtige Zählpunktnummer und den Namen des
        Vertragsinhabers. Es geht nur von hier aus hinaus, je Mitglied, immer mit Kopie an info@ischlstrom.org.
    </p>
    <p class="mb-6 text-sm text-gray-700 dark:text-gray-300">
        Vor dem Senden den Ablehnungsgrund in EEG-Faktura ansehen: ein Tippfehler neben einem
        aktiven Zählpunkt braucht kein Anschreiben, sondern wird dort gelöscht.
    </p>

    {#if data.members.length === 0}
        <p class="text-sm text-green-700 dark:text-green-400">Kein Zählpunkt ist abgelehnt.</p>
    {:else}
        {#if notParticipating.length > 0}
            <Heading tag="h5" class="mb-1">Mitglied nimmt noch nicht teil ({notParticipating.length})</Heading>
            {@render memberList(notParticipating)}
        {/if}
        {#if furtherPoint.length > 0}
            <Heading tag="h5" class="mb-1">Weiterer Zählpunkt abgelehnt, Mitglied nimmt teil ({furtherPoint.length})</Heading>
            {@render memberList(furtherPoint)}
        {/if}
    {/if}
</div>
