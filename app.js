const STORAGE_KEY = "codex-kanban-board-v1";

function createDefaultBoard() {
  return {
    columns: [
      {
        id: crypto.randomUUID(),
        title: "To do",
        cards: [
          { id: crypto.randomUUID(), text: "Map the board interactions" },
          { id: crypto.randomUUID(), text: "Add mobile-friendly drag" }
        ]
      },
      {
        id: crypto.randomUUID(),
        title: "In progress",
        cards: [{ id: crypto.randomUUID(), text: "Polish card editing states" }]
      },
      {
        id: crypto.randomUUID(),
        title: "Done",
        cards: [{ id: crypto.randomUUID(), text: "Persist board in localStorage" }]
      }
    ]
  };
}

const boardEl = document.querySelector("#board");
const dragLayer = document.querySelector("#dragLayer");
const columnTemplate = document.querySelector("#columnTemplate");
const cardTemplate = document.querySelector("#cardTemplate");
const addColumnButton = document.querySelector("#addColumn");
const resetButton = document.querySelector("#resetBoard");

let state = loadBoard();
let drag = null;

function cloneBoard(board) {
  return JSON.parse(JSON.stringify(board));
}

function loadBoard() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) : createDefaultBoard();
  } catch {
    return createDefaultBoard();
  }
}

function saveBoard() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function render() {
  boardEl.replaceChildren();

  state.columns.forEach((column) => {
    const columnNode = columnTemplate.content.firstElementChild.cloneNode(true);
    const titleInput = columnNode.querySelector(".column-title");
    const count = columnNode.querySelector(".count");
    const dropZone = columnNode.querySelector(".drop-zone");
    const addCard = columnNode.querySelector(".add-card");
    const deleteColumn = columnNode.querySelector(".delete-column");

    columnNode.dataset.columnId = column.id;
    dropZone.dataset.dropZone = column.id;
    titleInput.value = column.title;
    count.textContent = column.cards.length;

    titleInput.addEventListener("input", () => {
      column.title = titleInput.value.trimStart() || "Untitled";
      saveBoard();
    });

    deleteColumn.addEventListener("click", () => {
      if (state.columns.length === 1) return;
      state.columns = state.columns.filter((item) => item.id !== column.id);
      saveBoard();
      render();
    });

    addCard.addEventListener("click", () => {
      const card = { id: crypto.randomUUID(), text: "New card" };
      column.cards.push(card);
      saveBoard();
      render();
      requestAnimationFrame(() => {
        const cardInput = boardEl.querySelector(`[data-card-id="${card.id}"] .card-text`);
        cardInput?.focus();
        cardInput?.select();
      });
    });

    column.cards.forEach((card) => dropZone.appendChild(createCard(card, column.id)));
    boardEl.appendChild(columnNode);
  });
}

function createCard(card, columnId) {
  const cardNode = cardTemplate.content.firstElementChild.cloneNode(true);
  const textInput = cardNode.querySelector(".card-text");
  const deleteCard = cardNode.querySelector(".delete-card");

  cardNode.dataset.cardId = card.id;
  cardNode.dataset.columnId = columnId;
  textInput.value = card.text;
  fitTextarea(textInput);

  textInput.addEventListener("input", () => {
    card.text = textInput.value;
    fitTextarea(textInput);
    saveBoard();
  });

  deleteCard.addEventListener("click", () => {
    const column = findColumn(columnId);
    column.cards = column.cards.filter((item) => item.id !== card.id);
    saveBoard();
    render();
  });

  cardNode.addEventListener("pointerdown", (event) => {
    if (event.target.closest("button") || event.target.matches("textarea")) return;
    beginDrag(event, card.id, columnId, cardNode);
  });

  return cardNode;
}

function fitTextarea(textarea) {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

function findColumn(columnId) {
  return state.columns.find((column) => column.id === columnId);
}

function findCard(columnId, cardId) {
  return findColumn(columnId)?.cards.find((card) => card.id === cardId);
}

function beginDrag(event, cardId, fromColumnId, source) {
  const rect = source.getBoundingClientRect();
  const card = findCard(fromColumnId, cardId);
  const preview = source.cloneNode(true);
  const placeholder = document.createElement("div");

  source.setPointerCapture(event.pointerId);
  source.classList.add("dragging-source");
  preview.classList.add("drag-preview");
  preview.style.setProperty("--drag-width", `${rect.width}px`);
  preview.style.left = `${rect.left}px`;
  preview.style.top = `${rect.top}px`;
  placeholder.className = "placeholder";
  placeholder.style.height = `${rect.height}px`;
  source.after(placeholder);
  dragLayer.appendChild(preview);

  drag = {
    card,
    cardId,
    fromColumnId,
    pointerId: event.pointerId,
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
    placeholder,
    preview,
    source
  };

  source.addEventListener("pointermove", moveDrag);
  source.addEventListener("pointerup", endDrag);
  source.addEventListener("pointercancel", cancelDrag);
  moveDrag(event);
}

function moveDrag(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  event.preventDefault();

  drag.preview.style.left = `${event.clientX - drag.offsetX}px`;
  drag.preview.style.top = `${event.clientY - drag.offsetY}px`;

  const zone = getDropZone(event.clientX, event.clientY);
  document.querySelectorAll(".drop-zone.is-over").forEach((item) => item.classList.remove("is-over"));
  zone?.classList.add("is-over");
  if (!zone) return;

  const afterCard = getCardAfterPointer(zone, event.clientY);
  if (afterCard) {
    zone.insertBefore(drag.placeholder, afterCard);
  } else {
    zone.appendChild(drag.placeholder);
  }
}

function getDropZone(x, y) {
  drag.preview.hidden = true;
  const element = document.elementFromPoint(x, y);
  drag.preview.hidden = false;
  return element?.closest(".drop-zone");
}

function getCardAfterPointer(zone, y) {
  const cards = [...zone.querySelectorAll(".card:not(.dragging-source)")];
  return cards.reduce(
    (closest, child) => {
      const box = child.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) {
        return { offset, element: child };
      }
      return closest;
    },
    { offset: Number.NEGATIVE_INFINITY, element: null }
  ).element;
}

function endDrag(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const toColumnId = drag.placeholder.closest(".drop-zone")?.dataset.dropZone;

  if (toColumnId) {
    const fromColumn = findColumn(drag.fromColumnId);
    const toColumn = findColumn(toColumnId);
    fromColumn.cards = fromColumn.cards.filter((card) => card.id !== drag.cardId);
    const nextCardId = drag.placeholder.nextElementSibling?.dataset.cardId;
    const targetIndex = nextCardId ? toColumn.cards.findIndex((card) => card.id === nextCardId) : toColumn.cards.length;
    toColumn.cards.splice(targetIndex, 0, drag.card);
    saveBoard();
  }

  cleanupDrag();
  render();
}

function cancelDrag() {
  cleanupDrag();
  render();
}

function cleanupDrag() {
  if (!drag) return;
  drag.source.removeEventListener("pointermove", moveDrag);
  drag.source.removeEventListener("pointerup", endDrag);
  drag.source.removeEventListener("pointercancel", cancelDrag);
  drag.preview.remove();
  drag.placeholder.remove();
  drag.source.classList.remove("dragging-source");
  document.querySelectorAll(".drop-zone.is-over").forEach((item) => item.classList.remove("is-over"));
  drag = null;
}

addColumnButton.addEventListener("click", () => {
  const column = { id: crypto.randomUUID(), title: "New column", cards: [] };
  state.columns.push(column);
  saveBoard();
  render();
  requestAnimationFrame(() => {
    const input = boardEl.querySelector(`[data-column-id="${column.id}"] .column-title`);
    input?.focus();
    input?.select();
  });
});

resetButton.addEventListener("click", () => {
  state = createDefaultBoard();
  saveBoard();
  render();
});

render();
