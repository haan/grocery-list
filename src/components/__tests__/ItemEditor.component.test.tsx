/** Shared editor: edits stay local until Save; closing discards the draft. */

import React from 'react';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { View, Text, Pressable } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { tinyPhoto } from '../../../qa/photoFixture';

const mockCamera = {
  permission: { granted: true, canAskAgain: false },
  capture: jest.fn(), save: jest.fn(), resize: jest.fn(), remove: jest.fn(),
};
jest.mock('expo-camera', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    useCameraPermissions: () => [mockCamera.permission, jest.fn(), jest.fn()],
    CameraView: React.forwardRef((props: any, ref: any) => {
      React.useImperativeHandle(ref, () => ({ takePictureAsync: mockCamera.capture }));
      React.useEffect(() => { props.onCameraReady(); }, []);
      return React.createElement(View, { accessibilityLabel: 'Live camera', animateShutter: props.animateShutter });
    }),
  };
});
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: () => ({
    resize: mockCamera.resize, release: jest.fn(),
    renderAsync: async () => ({ saveAsync: mockCamera.save, release: jest.fn() }),
  }) },
}));
jest.mock('expo-file-system', () => ({
  File: function File() { return { exists: true, delete: mockCamera.remove }; },
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 412, height: 915 },
  insets: { top: 24, left: 0, right: 0, bottom: 24 },
};

jest.mock('expo-haptics', () => ({
  selectionAsync: () => Promise.resolve(),
  notificationAsync: () => Promise.resolve(),
  NotificationFeedbackType: { Warning: 'warning' },
}));
jest.mock('expo-font', () => ({
  useFonts: () => [true, null],
  isLoaded: () => true,
  loadAsync: () => Promise.resolve(),
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
// SQLite persistence is fire-and-forget; stub it so nothing touches a real DB.
jest.mock('../../store/db', () => ({
  loadHistory: () => Promise.resolve([]),
  recordHistory: () => Promise.resolve(),
  deleteHistory: () => Promise.resolve(),
  putHistory: () => Promise.resolve(),
  loadAllLists: () => Promise.resolve([]),
  saveList: () => Promise.resolve(),
  deleteListFromDb: () => Promise.resolve(),
  putTombstone: () => Promise.resolve(),
  removeTombstone: () => Promise.resolve(),
  getSyncMeta: () => Promise.resolve(null),
  setSyncMeta: () => Promise.resolve(),
  getAppSetting: () => Promise.resolve(null),
  setAppSetting: () => Promise.resolve(),
}));

import { useItemEditor } from '../ItemEditor';
import { useListsStore } from '../../store/lists';
import { useAccountStore } from '../../store/account';
import { makeItem, makeList, type GroceryItem } from '../../data/list';

const LIST_ID = 'l-test';
const ITEM_ID = 'i-test';

function seed(overrides: Partial<GroceryItem> = {}) {
  const list = makeList('Weekly shop');
  const item: GroceryItem = {
    ...makeItem('Milk', 'en', 'Dairy & eggs'),
    id: ITEM_ID,
    quantity: 2,
    ...overrides,
  };
  useListsStore.setState({ lists: [{ ...list, id: LIST_ID, items: [item] }], photos: new Map() });
  useAccountStore.setState({ hydrated: true, history: [] });
}

function Harness({ onRemove }: { onRemove?: (i: GroceryItem) => void }) {
  const { open, element } = useItemEditor();
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="trigger"
        onPress={() =>
          open({ listId: LIST_ID, itemId: ITEM_ID, onRemove: onRemove ?? (() => {}) })
        }
      >
        <Text>trigger</Text>
      </Pressable>
      {element}
    </View>
  );
}

function wrap(ui: React.ReactElement) {
  return <SafeAreaProvider initialMetrics={METRICS}>{ui}</SafeAreaProvider>;
}

const curItem = () =>
  useListsStore.getState().lists.find((l) => l.id === LIST_ID)!.items.find((i) => i.id === ITEM_ID)!;
const curList = () => useListsStore.getState().lists.find((l) => l.id === LIST_ID)!;

async function openEditor(user: ReturnType<typeof userEvent.setup>) {
  await user.press(screen.getByRole('button', { name: 'trigger' }));
}

describe('useItemEditor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    seed();
  });

  it('previews, retakes, edits and removes a photo only on Save', async () => {
    mockCamera.capture.mockImplementation(async () => ({ width: 960, height: 1280, release: jest.fn() }));
    mockCamera.save.mockResolvedValueOnce({ base64: 'a'.repeat(120000), uri: 'cache://large' })
      .mockResolvedValue({ base64: tinyPhoto, uri: 'cache://small' });
    const user = userEvent.setup({ delay: 0 });
    await render(wrap(<Harness />));
    const tap = (name: string) => user.press(screen.getByRole('button', { name }));
    const current = () => useListsStore.getState().photos.get(ITEM_ID);
    await openEditor(user);
    await tap('Increase');
    await tap('Add photo');
    expect(screen.getByLabelText('Live camera').props.animateShutter).toBe(false);
    await tap('Take photo');
    expect(mockCamera.resize).toHaveBeenCalledWith({ height: 1024 });
    expect(mockCamera.remove).toHaveBeenCalledTimes(2);
    await tap('Retake');
    expect(screen.getByLabelText('Live camera').props.animateShutter).toBe(false);
    await tap('Take photo');
    await tap('Use photo');
    expect(current()).toBeUndefined();
    expect(screen.getByLabelText('Photo preview')).toBeTruthy();
    await tap('Save');
    expect(curItem().quantity).toBe(3);
    expect(current()?.data).toEqual(tinyPhoto);
    expect(JSON.stringify(curList())).not.toContain(tinyPhoto);
    await openEditor(user);
    await tap('Replace photo');
    await tap('Take photo');
    await tap('Cancel');
    await tap('Remove photo');
    await tap('Cancel');
    expect(current()?.data).toEqual(tinyPhoto);
    await openEditor(user);
    await tap('Remove photo');
    await tap('Save');
    expect(current()?.digest).toBeNull();
    expect(current()?.data).toBeUndefined();
  });

  it('lets the user retry a failed preview without losing the item draft', async () => {
    mockCamera.capture.mockImplementation(async () => ({ width: 960, height: 1280, release: jest.fn() }));
    mockCamera.save.mockResolvedValue({ base64: tinyPhoto, uri: 'cache://small' });
    const user = userEvent.setup({ delay: 0 });
    await render(wrap(<Harness />));
    const tap = (name: string) => user.press(screen.getByRole('button', { name }));
    await openEditor(user);
    await tap('Increase');
    await tap('Add photo');
    await tap('Take photo');
    await fireEvent(screen.getByLabelText('Photo preview'), 'error');
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Use photo' })).toBeNull();
    await tap('Retry');
    await tap('Take photo');
    await tap('Use photo');
    expect(useListsStore.getState().photos.get(ITEM_ID)).toBeUndefined();
    await tap('Save');
    expect(curItem().quantity).toBe(3);
    expect(useListsStore.getState().photos.get(ITEM_ID)?.data).toBe(tinyPhoto);
  });

  it('recovers from denied camera access without losing the item draft', async () => {
    mockCamera.permission.granted = false;
    try {
      const user = userEvent.setup({ delay: 0 });
      await render(wrap(<Harness />));
      await openEditor(user);
      await user.press(screen.getByRole('button', { name: 'Increase' }));
      await user.press(screen.getByRole('button', { name: 'Add photo' }));
      expect(screen.queryByLabelText('Live camera')).toBeNull();
      expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy();
      await user.press(screen.getByRole('button', { name: 'Cancel' }));
      await user.press(screen.getByRole('button', { name: 'Save' }));
      expect(curItem().quantity).toBe(3);
    } finally { mockCamera.permission.granted = true; }
  });

  it('recategorizes the item to another aisle after choosing an aisle', async () => {
    const user = userEvent.setup({ delay: 0 });
    await render(wrap(<Harness />));
    await openEditor(user);

    expect(curItem().category).toBe('Dairy & eggs');
    await user.press(screen.getByRole('button', { name: 'Aisle' }));
    await user.press(screen.getByRole('button', { name: 'Uebst a Geméis' }));
    expect(curItem().category).toBe('Dairy & eggs');
    await user.press(screen.getByRole('button', { name: 'Save' }));
    expect(curItem().category).toBe('Produce');
  });

  it('steps quantity up via the Stepper', async () => {
    const user = userEvent.setup({ delay: 0 });
    await render(wrap(<Harness />));
    await openEditor(user);

    expect(curItem().quantity).toBe(2);
    await user.press(screen.getByRole('button', { name: 'Increase' }));
    expect(curItem().quantity).toBe(2);
    await user.press(screen.getByRole('button', { name: 'Save' }));
    expect(curItem().quantity).toBe(3);
  });

  it('learns the edited name when choosing an aisle before closing', async () => {
    const user = userEvent.setup({delay:0});
    await render(wrap(<Harness />));
    await openEditor(user);
    const input = screen.getByLabelText('Item', {includeHiddenElements:true});
    await user.clear(input);
    await user.type(input, 'Bio Mëllech 1L');
    await user.press(screen.getByRole('button', { name: 'Aisle' }));
    await user.press(screen.getByRole('button', {name:'Uebst a Geméis'}));
    expect(curItem().name).toBe('Milk');
    await user.press(screen.getByRole('button', { name: 'Save' }));
    expect(curItem().name).toBe('Bio Mëllech 1L');
    expect(curList().aislePreferences).toEqual([expect.objectContaining({
      id:'name:bio mellech 1l', category:'Produce',
    })]);
  });

  it('offers existing custom aisles without an aisle creation shortcut', async () => {
    useListsStore.getState().addCategory(curList().id, 'Deli');
    const user = userEvent.setup({ delay: 0 });
    await render(wrap(<Harness />));
    await openEditor(user);

    expect(screen.queryByRole('button', { name: 'New aisle' })).toBeNull();
    expect(screen.queryByLabelText('Name this aisle')).toBeNull();
    await user.press(screen.getByRole('button', { name: 'Aisle' }));
    await user.press(screen.getByRole('button', { name: 'Deli' }));
    await user.press(screen.getByRole('button', { name: 'Save' }));
    expect(curList().categoryOrder).toContain('Deli');
    expect(curItem().category).toBe('Deli');
    expect(curList().aislePreferences).toEqual([expect.objectContaining({ id: 'name:milk', category: 'Deli' })]);
  });

  it('commits an edited name on Save and closes', async () => {
    const user = userEvent.setup({ delay: 0 });
    await render(wrap(<Harness />));
    await openEditor(user);

    const nameInput = screen.getByLabelText('Item', { includeHiddenElements: true });
    await user.clear(nameInput);
    await user.type(nameInput, 'Oat milk');
    await user.press(screen.getByRole('button', { name: 'Save' }));

    expect(curItem().name).toBe('Oat milk');
    // Sheet closed — the editor header is gone.
    expect(screen.queryByRole('header', { name: 'Edit item' })).toBeNull();
  });

  it('commits an edited note on Save', async () => {
    const user = userEvent.setup({ delay: 0 });
    await render(wrap(<Harness />));
    await openEditor(user);

    const noteInput = screen.getByLabelText('Note', { includeHiddenElements: true });
    await user.type(noteInput, 'the big one');
    await user.press(screen.getByRole('button', { name: 'Save' }));

    expect(curItem().note).toBe('the big one');
  });

  it('discards pending edits via the scrim (Close)', async () => {
    const user = userEvent.setup({ delay: 0 });
    await render(wrap(<Harness />));
    await openEditor(user);

    const nameInput = screen.getByLabelText('Item', { includeHiddenElements: true });
    await user.clear(nameInput);
    await user.type(nameInput, 'Whole milk');
    await user.press(screen.getByRole('button', { name: 'Close' }));

    expect(curItem().name).toBe('Milk');
    expect(screen.queryByRole('header', { name: 'Edit item' })).toBeNull();
  });

  it('bubbles the item to onRemove and closes when Remove is pressed', async () => {
    const user = userEvent.setup({ delay: 0 });
    const onRemove = jest.fn();
    await render(wrap(<Harness onRemove={onRemove} />));
    await openEditor(user);

    await user.press(screen.getByRole('button', { name: 'Remove' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onRemove.mock.calls[0][0].id).toBe(ITEM_ID);
    expect(screen.queryByRole('header', { name: 'Edit item' })).toBeNull();
  });
});
