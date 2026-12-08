// Adapted from Firefox's Lists widget; this Source Code Form is subject to the
// terms of the Mozilla Public License, v. 2.0. See https://mozilla.org/MPL/2.0/.
import React, { useEffect, useState } from "react";
import emptyListImage from "../../upstream/firefox/browser/extensions/newtab/data/content/assets/lists-empty-state-comet.svg";
import { perform, updateRecord, useRecord } from "../storage.js";
import { WidgetMenu } from "../widget-menu.jsx";

const initial = { defaultLabelUpdated: true, selected: "default", lists: [{ id: "default", label: "Default", tasks: [] }] };
const change = (transform, success) => perform(updateRecord("lists", initial, value => transform(value.defaultLabelUpdated ? value : {
  ...value, defaultLabelUpdated: true,
  lists: value.lists.map(list => list.id === "default" && list.label === "Checklist" ? { ...list, label: "Default" } : list),
})), success);

function TextForm({ label, button, onSave, initialText = "", limit = 100 }) {
  const [text, setText] = useState(initialText);
  return <form className="actions" onSubmit={event => {
    event.preventDefault();
    if (text.trim()) onSave(text.trim(), () => setText(""));
  }}>
    <input aria-label={label} placeholder={label} maxLength={limit} value={text} onChange={event => setText(event.target.value)} required />
    <button disabled={!text.trim()}>{button}</button>
  </form>;
}

export function Lists({ main = false }) {
  const { selected, lists, defaultLabelUpdated } = useRecord("lists", initial);
  useEffect(() => {
    if (!defaultLabelUpdated) change(value => value);
  }, [defaultLabelUpdated]);
  const list = lists.find(item => item.id === selected);
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const createList = (label, success) => {
    const id = crypto.randomUUID();
    change(value => ({ ...value, selected: id, lists: [...value.lists, { id, label, tasks: [] }] }), success);
  };
  const select = id => change(value => value.lists.some(l => l.id === id) ? { ...value, selected: id } : value);
  const addTask = <TextForm label="Add a task" button="Add" onSave={(value, success) => changeTasks(tasks =>
    [...tasks, { id: crypto.randomUUID(), value, completed: false }], success)} />;
  const updateList = (transform, success) => change(value => {
    if (!value.lists.some(item => item.id === selected)) throw new Error("This list has been removed in another tab.");
    return { ...value, lists: value.lists.map(item => item.id === selected ? transform(item) : item) };
  }, success);
  const changeTasks = (transform, success) => updateList(value => ({ ...value, tasks: transform(value.tasks) }), success);
  const taskRow = task => <li key={task.id}>
    {editing === task.id ? <TextForm label="Edit task" button="Save" initialText={task.value} onSave={text =>
      changeTasks(tasks => tasks.map(t => t.id === task.id ? { ...t, value: text } : t), () => setEditing(null))} /> :
      <div className="task-row"><label><input type="checkbox" checked={task.completed} onChange={() =>
        changeTasks(tasks => tasks.map(t => t.id === task.id ? { ...t, completed: !t.completed } : t))} /> {task.value}</label>
        <button aria-label={`Edit ${task.value}`} onClick={() => setEditing(task.id)}>Edit</button>
        <button aria-label={`Delete ${task.value}`} onClick={() => changeTasks(tasks => tasks.filter(t => t.id !== task.id))}>Delete</button></div>}
  </li>;
  const completed = list.tasks.filter(task => task.completed);
  return <>
    <WidgetMenu title="Lists"><h3>Manage lists</h3>
      <TextForm label="New list name" button="Create" limit={30} onSave={createList} />
      <TextForm label="Rename this list" button="Rename" limit={30} onSave={(label, success) => updateList(item => ({ ...item, label }), success)} />
      <button disabled={lists.length < 2} onClick={() => {
        if (!window.confirm(`Delete "${list.label}" and its tasks?`)) return;
        change(value => {
          if (value.lists.length < 2) throw new Error("Keep at least one list.");
          const lists = value.lists.filter(l => l.id !== selected);
          return { ...value, selected: lists.some(l => l.id === value.selected) ? value.selected : lists[0].id, lists };
        });
      }}>Delete this list</button>
    </WidgetMenu>
    {main ? <div className="widget-body lists-main">
      <div className="list-tabs" role="group" aria-label="Lists">
        {lists.map(l => <button key={l.id} aria-pressed={l.id === selected} onClick={() => select(l.id)}>{l.label}</button>)}
        <button className="new-list-button" aria-expanded={creating} onClick={() => setCreating(!creating)}>+ New list</button>
      </div>
      {creating && <TextForm label="New list name" button="Create" limit={30} onSave={(label, success) =>
        createList(label, () => { success(); setCreating(false); })} />}
      <div className="list-columns">
        <section aria-labelledby="open-tasks-heading">
          <h3 id="open-tasks-heading">To do ({list.tasks.length - completed.length})</h3>
          {addTask}
          {!list.tasks.length && <img className="empty-list" width="75" height="66" src={emptyListImage} alt="" />}
          <ul className="tasks">{list.tasks.filter(t => !t.completed).map(taskRow)}</ul>
        </section>
        <section aria-labelledby="done-tasks-heading">
          <h3 id="done-tasks-heading">Completed ({completed.length})</h3>
          {completed.length ? <ul className="tasks">{completed.map(taskRow)}</ul> : <p className="list-empty-note">Ticked tasks move here.</p>}
        </section>
      </div>
    </div> : <div className="widget-body">
      <label className="list-select">List <select value={selected} onChange={event => select(event.target.value)}>
        {lists.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}</select></label>
      {addTask}
      {!list.tasks.length && <img className="empty-list" width="75" height="66" src={emptyListImage} alt="" />}
      <ul className="tasks">{list.tasks.filter(t => !t.completed).map(taskRow)}</ul>
      {completed.length > 0 && <details open={!list.tasks.some(task => !task.completed)}><summary>Completed ({completed.length})</summary><ul className="tasks">{completed.map(taskRow)}</ul></details>}
    </div>}
  </>;
}
