import { createChange, createReorder, definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/react/primitive';

// A sortable list of cards, dragged by a handle (pointer or keyboard),
// built on ui-sdk's createReorder behavior.
const sortableCities = definePrimitive({
  name: 'sortable-cities',
  options: {
    value: 'value',
    onValueChange: 'callback',
    label: 'value',
  },
  controlled: ['value'],
  state: (options) => ({ value: options.value ?? [], moving: null }),
  sync: (options) => (options.value === undefined ? {} : { value: options.value }),
  api: (context) => {
    const change = createChange(context);
    return {
      reorder: createReorder(context, {
        slot: 'item',
        key: 'value',
        draft: 'moving',
        orientation: () => 'grid',
        set: (value, details) => change('value', value, details),
        label: (key) => context.options().label?.(key),
      }),
    };
  },
  slots: (slot) => ({
    root: slot({
      state: (state, { api }) => ({ order: api.reorder.order(state) }),
      attrs: () => ({ role: 'list', 'aria-roledescription': 'sortable list' }),
    }),
    item: slot({
      props: { value: 'string' },
      attrs: (state, part) => ({
        role: 'listitem',
        'data-key': part.key,
        'data-moving': part.api.reorder.moving(state, part.key) ? '' : undefined,
        'data-dragging': part.api.reorder.dragging(state, part.key) ? '' : undefined,
      }),
      bind: (el, part) => part.api.reorder.bind(el, part),
    }),
    handle: slot({
      props: { value: { kind: 'string', from: 'item' } },
      attrs: () => ({
        type: 'button',
        'aria-describedby': 'reorder-help',
        style: 'touch-action:none',
      }),
      on: {
        keydown: (event, { api, key }) => api.reorder.keydown(event, key),
        pointerdown: (event, { api, key }) => api.reorder.pointerdown(event, key),
      },
    }),
  }),
});

export const {
  Root: SortableList,
  Item: SortableItem,
  Handle: SortableHandle,
} = createParts(sortableCities, {
  root: 'ul',
  item: 'li',
  handle: 'button',
});
