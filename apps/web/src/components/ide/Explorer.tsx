"use client";

// Project explorer (P-R3, P-R4): folder tree with new file/folder, rename, delete and
// drag-to-move; the devices of the project with "add device".
import Link from "next/link";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  addDevice,
  addFolder,
  allFolders,
  cleanPath,
  freeDeviceId,
  movePath,
  removePath,
  toIdent,
  writeFile,
  type DeviceKind,
  type Project,
} from "@/lib/projects";
import { deviceFile } from "@/lib/layout";
import type { TargetIndex } from "@/lib/targets";
import { Icon } from "@/components/Icon";
import styles from "./ide.module.css";

interface Node {
  name: string;
  path: string;
  folder: boolean;
  children: Node[];
}

function tree(p: Project): Node[] {
  const root: Node = { name: "", path: "", folder: true, children: [] };
  const folderNode = (path: string): Node => {
    let node = root;
    if (!path) return node;
    let acc = "";
    for (const part of path.split("/")) {
      acc = acc ? `${acc}/${part}` : part;
      let next = node.children.find((c) => c.folder && c.name === part);
      if (!next) {
        next = { name: part, path: acc, folder: true, children: [] };
        node.children.push(next);
      }
      node = next;
    }
    return node;
  };
  for (const f of allFolders(p)) folderNode(f);
  for (const path of Object.keys(p.files)) {
    const i = path.lastIndexOf("/");
    folderNode(i < 0 ? "" : path.slice(0, i)).children.push({
      name: path.slice(i + 1),
      path,
      folder: false,
      children: [],
    });
  }
  const sort = (n: Node) => {
    n.children.sort((a, b) => (a.folder === b.folder ? a.name.localeCompare(b.name) : a.folder ? -1 : 1));
    n.children.forEach(sort);
  };
  sort(root);
  return root.children;
}

export function Explorer({
  show = "files",
  project,
  targets,
  active,
  onOpen,
  onChange,
}: {
  /** Rail choice: the file tree, or the devices of the project. */
  show?: "files" | "devices";
  project: Project;
  targets: TargetIndex;
  active: string | null;
  onOpen: (path: string) => void;
  onChange: (p: Project) => void;
}) {
  const t = useTranslations("explorer");
  const tk = useTranslations("projects.kinds");
  const nodes = useMemo(() => tree(project), [project]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [newType, setNewType] = useState("");

  const baseFolder = () => {
    if (!selected) return "";
    if (allFolders(project).includes(selected)) return `${selected}/`;
    const i = selected.lastIndexOf("/");
    return i < 0 ? "" : selected.slice(0, i + 1);
  };

  const newFile = () => {
    const raw = window.prompt(t("filePrompt"), `${baseFolder()}new.neuron`);
    if (raw === null) return;
    const path = cleanPath(raw);
    if (!path) return window.alert(t("badPath"));
    if (project.files[path] !== undefined || allFolders(project).includes(path)) return window.alert(t("exists"));
    onChange(writeFile(project, path, ""));
    onOpen(path);
  };

  const newFolder = () => {
    const raw = window.prompt(t("folderPrompt"), baseFolder() || "docs");
    if (raw === null) return;
    const path = cleanPath(raw);
    if (!path) return window.alert(t("badPath"));
    onChange(addFolder(project, path));
  };

  const rename = () => {
    if (!selected) return;
    const raw = window.prompt(t("renamePrompt"), selected);
    if (raw === null) return;
    const path = cleanPath(raw);
    if (!path) return window.alert(t("badPath"));
    const next = movePath(project, selected, path);
    if (!next) return window.alert(t("exists"));
    onChange(next);
    setSelected(path);
    if (active === selected) onOpen(path);
  };

  const remove = () => {
    if (!selected || !window.confirm(t("deleteConfirm", { path: selected }))) return;
    onChange(removePath(project, selected));
    setSelected(null);
  };

  const move = (from: string, folder: string) => {
    const name = from.slice(from.lastIndexOf("/") + 1);
    const to = folder ? `${folder}/${name}` : name;
    if (to === from || to.startsWith(`${from}/`)) return;
    const next = movePath(project, from, to);
    if (!next) return window.alert(t("exists"));
    onChange(next);
    if (active === from) onOpen(to);
  };

  const options = useMemo(
    () => [
      ...targets.boards.map((b) => ({ kind: b.kind as DeviceKind, type: b.name })),
      ...targets.devices
        .filter((d) => ["plc", "fpga", "robot", "host"].includes(d.kind))
        .map((d) => ({ kind: d.kind as DeviceKind, type: d.name })),
    ],
    [targets],
  );

  const addDev = () => {
    const opt = options.find((o) => `${o.kind}:${o.type}` === newType);
    if (!opt) return;
    const base = toIdent(opt.kind === "mcu" ? opt.type.split("_")[0] ?? "mcu" : opt.kind);
    const id = freeDeviceId(project, base);
    const next = addDevice(project, { id, kind: opt.kind, type: opt.type }, targets);
    onChange(next);
    onOpen(deviceFile(id));
    setNewType("");
  };

  const render = (list: Node[], depth: number) =>
    list.map((n) => {
      const isOpen = open[n.path] ?? true;
      return (
        <li key={n.path}>
          <button
            className={styles.treeItem}
            style={{ paddingLeft: 8 + depth * 14 }}
            aria-pressed={selected === n.path}
            aria-current={active === n.path ? "true" : undefined}
            aria-expanded={n.folder ? isOpen : undefined}
            data-drop={dropTarget === n.path ? "true" : undefined}
            draggable={!n.folder}
            onDragStart={(e) => e.dataTransfer.setData("text/plain", n.path)}
            onDragOver={(e) => {
              if (n.folder) {
                e.preventDefault();
                setDropTarget(n.path);
              }
            }}
            onDragLeave={() => setDropTarget(null)}
            onDrop={(e) => {
              e.preventDefault();
              setDropTarget(null);
              const from = e.dataTransfer.getData("text/plain");
              if (from && n.folder) move(from, n.path);
            }}
            onClick={() => {
              setSelected(n.path);
              if (n.folder) setOpen({ ...open, [n.path]: !isOpen });
              else onOpen(n.path);
            }}
          >
            {n.folder ? (isOpen ? "▾ " : "▸ ") : "  "}
            {n.name}
          </button>
          {n.folder && isOpen && n.children.length > 0 && <ul className={styles.tree}>{render(n.children, depth + 1)}</ul>}
        </li>
      );
    });

  return (
    <div>
      {show === "files" && (
        <>
      <div className={styles.explorerBar}>
        <h2 className={styles.heading}>{t("title")}</h2>
        <span style={{ flex: 1 }} />
        <button onClick={newFile} title={t("newFile")} aria-label={t("newFile")}>
          <Icon name="plus" size={14} />
        </button>
        <button onClick={newFolder} title={t("newFolder")} aria-label={t("newFolder")}>
          <Icon name="files" size={14} />
        </button>
        <button onClick={rename} disabled={!selected} title={t("rename")} aria-label={t("rename")}>
          <Icon name="edit" size={14} />
        </button>
        <button onClick={remove} disabled={!selected} title={t("delete")} aria-label={t("delete")}>
          <Icon name="trash" size={14} />
        </button>
      </div>
      <ul
        className={styles.tree}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const from = e.dataTransfer.getData("text/plain");
          if (from && e.target === e.currentTarget) move(from, "");
        }}
      >
        {render(nodes, 0)}
      </ul>
      <p className={styles.muted}>{t("moveHint")}</p>
        </>
      )}
      {show === "devices" && (
        <>

      <h2 className={styles.heading}>{t("devices")}</h2>
      <Link href={`/lab?project=${encodeURIComponent(project.id)}`} className={styles.systemLink}>
        ⧉ {t("openSystem")}
      </Link>
      <ul className={styles.tree}>
        {project.devices.map((d) => (
          <li key={d.id}>
            <button className={styles.treeItem} onClick={() => onOpen(deviceFile(d.id))}>
              <strong>{d.id}</strong> <span className={styles.muted}>{tk(d.kind)} · {d.type}</span>
            </button>
          </li>
        ))}
      </ul>
      <div style={{ display: "flex", gap: 4, marginTop: 6 }}>
        <select aria-label={t("addDevice")} value={newType} onChange={(e) => setNewType(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
          <option value="">{t("addDevice")}…</option>
          {(["mcu", "plc", "fpga", "robot", "host"] as const).map((k) => (
            <optgroup key={k} label={tk(k)}>
              {options
                .filter((o) => o.kind === k)
                .map((o) => (
                  <option key={o.type} value={`${o.kind}:${o.type}`}>
                    {o.type}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <button onClick={addDev} disabled={!newType}>
          <Icon name="plus" size={14} />
        </button>
      </div>
        </>
      )}
    </div>
  );
}
