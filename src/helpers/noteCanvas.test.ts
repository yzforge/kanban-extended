import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  appendMissingNotesToCanvas,
  attachCanvasLinkToNote,
  buildProjectIdeasCanvas,
  detachCanvasLinkFromNote,
  extractCanvasLinkTarget,
  parseCanvasDocument,
  parseNoteOutlineTree,
  stripCanvasLinkForDisplay,
} from './noteCanvas.ts';

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

describe('project note canvas links', () => {
  it('attaches, extracts, and detaches .canvas links without harming .md links or sublists', () => {
    const plain = '数据集方案\n- 自己上传\n  - ①格式校验';
    const withCanvas = attachCanvasLinkToNote(plain, '[[notes/数据集方案.canvas|导图]]');
    assert.equal(
      withCanvas,
      '数据集方案 [[notes/数据集方案.canvas|导图]]\n- 自己上传\n  - ①格式校验'
    );
    assert.equal(extractCanvasLinkTarget(withCanvas), 'notes/数据集方案.canvas');
    assert.equal(stripCanvasLinkForDisplay(withCanvas), plain);

    // Replacing existing canvas link does not duplicate
    const replaced = attachCanvasLinkToNote(withCanvas, '[[notes/数据集新.canvas|导图]]');
    assert.equal(replaced, '数据集方案 [[notes/数据集新.canvas|导图]]\n- 自己上传\n  - ①格式校验');

    // Coexists cleanly with a .md detail note link on the same first line
    const withBoth = attachCanvasLinkToNote(
      '[[notes/数据集方案|数据集方案]]\n- 自己上传',
      '[[notes/数据集方案.canvas|导图]]'
    );
    assert.equal(
      withBoth,
      '[[notes/数据集方案|数据集方案]] [[notes/数据集方案.canvas|导图]]\n- 自己上传'
    );
    assert.equal(extractCanvasLinkTarget(withBoth), 'notes/数据集方案.canvas');

    // Detaching matching .canvas link preserves the .md detail link and sub-bullets
    assert.equal(
      detachCanvasLinkFromNote(withBoth, (t) => t === 'notes/数据集方案.canvas'),
      '[[notes/数据集方案|数据集方案]]\n- 自己上传'
    );
    // Non-matching target leaves note untouched
    assert.equal(
      detachCanvasLinkFromNote(withBoth, (t) => t === 'notes/其他.canvas'),
      withBoth
    );
  });
});

describe('outline tree parsing and JSON Canvas 1.0 layout', () => {
  const sketchedNote = [
    '数据集',
    '- 自己上传',
    '  - ①格式校验',
    '  - ②提示用户数据仅保存本地',
    '- 平台拉取',
  ].join('\n');

  it('parses indented bullet notes into nested outline trees', () => {
    const tree = parseNoteOutlineTree(sketchedNote);
    assert.ok(tree);
    assert.equal(tree.text, '数据集');
    assert.equal(tree.children.length, 2);
    assert.equal(tree.children[0].text, '自己上传');
    assert.deepEqual(
      tree.children[0].children.map((c) => c.text),
      ['①格式校验', '②提示用户数据仅保存本地']
    );
    assert.equal(tree.children[1].text, '平台拉取');
  });

  it('builds non-overlapping rightward and downward canvases with directional arrows', () => {
    for (const dir of ['right', 'down'] as const) {
      const doc = buildProjectIdeasCanvas('Project', [sketchedNote], dir);
      assert.equal(doc.nodes.length, 6);
      assert.equal(doc.edges.length, 5);

      // Verify unique 16-char lowercase hex IDs
      const ids = new Set([...doc.nodes.map((n) => n.id), ...doc.edges.map((e) => e.id)]);
      assert.equal(ids.size, 11);
      for (const id of ids) {
        assert.match(id, /^[0-9a-f]{16}$/);
      }

      // Verify directional edge sides
      for (const edge of doc.edges) {
        assert.equal(edge.fromSide, dir === 'right' ? 'right' : 'bottom');
        assert.equal(edge.toSide, dir === 'right' ? 'left' : 'top');
        assert.equal(edge.toEnd, 'arrow');
      }

      // Verify zero node overlap
      for (let i = 0; i < doc.nodes.length; i++) {
        for (let j = i + 1; j < doc.nodes.length; j++) {
          assert.equal(
            rectsOverlap(doc.nodes[i], doc.nodes[j]),
            false,
            `Nodes ${i} and ${j} overlapped in ${dir} layout`
          );
        }
      }
    }
  });

  it('builds project ideas canvas and incrementally appends only missing notes', () => {
    const initial = buildProjectIdeasCanvas(
      'gpustack',
      [sketchedNote, '封装镜像让缓存自动指定 tmp'],
      'right'
    );
    assert.equal(initial.nodes.length, 7); // root + 5 from sketchedNote + 1 single note

    // Simulate user customizing node position and adding a manual node/group
    initial.nodes[0].x = -120;
    initial.nodes.push({
      id: 'aaaa1111bbbb2222',
      type: 'group',
      x: -200,
      y: -200,
      width: 400,
      height: 300,
    });

    const synced = appendMissingNotesToCanvas(
      initial,
      [sketchedNote, '封装镜像让缓存自动指定 tmp', '异常归因不能只看退出码'],
      'right'
    );
    assert.equal(synced.addedCount, 1);
    assert.equal(synced.canvas.nodes.length, initial.nodes.length + 1);
    // Existing custom position and group preserved untouched
    assert.equal(synced.canvas.nodes[0].x, -120);
    assert.ok(synced.canvas.nodes.some((n) => n.id === 'aaaa1111bbbb2222'));

    // Re-running sync with same notes is a no-op
    const repeat = appendMissingNotesToCanvas(
      synced.canvas,
      [sketchedNote, '封装镜像让缓存自动指定 tmp', '异常归因不能只看退出码'],
      'right'
    );
    assert.equal(repeat.addedCount, 0);
  });

  it('extracts and detaches inline .canvas links on task lines with priority, dates, tags, and block-ids', () => {
    const taskRaw =
      '[[docs/D13.md|D13]] [[docs/D13.canvas|导图]] #P0 @{2026-12-31} #部署 #后端 ^abc123\n补充说明';
    assert.equal(extractCanvasLinkTarget(taskRaw), 'docs/D13.canvas');
    assert.equal(
      detachCanvasLinkFromNote(taskRaw, (t) => t === 'docs/D13.canvas'),
      '[[docs/D13.md|D13]] #P0 @{2026-12-31} #部署 #后端 ^abc123\n补充说明'
    );
    // Ignores .canvas inside inline code spans
    const codeTask = '参考 `[[docs/example.canvas]]` 排查问题 #P1';
    assert.equal(extractCanvasLinkTarget(codeTask), null);
    assert.equal(detachCanvasLinkFromNote(codeTask), codeTask);
  });
});

describe('safe project canvas updates', () => {
  it('matches full branches with multiplicity, never project or child labels', () => {
    const initial = buildProjectIdeasCanvas('项目', ['甲\n- 验收']);
    initial.custom = { test: true };
    const notes = ['甲\n- 验收', '验收\n- 新正文', '甲\n- 第二份', '项目', '项目'];
    const result = appendMissingNotesToCanvas(initial, notes, 'right', '项目');
    assert.equal(result.addedCount, 4);
    assert.deepEqual(result.canvas.custom, initial.custom);
    assert.deepEqual(result.canvas.nodes.slice(0, initial.nodes.length), initial.nodes);
    assert.deepEqual(result.canvas.edges.slice(0, initial.edges.length), initial.edges);
    assert.equal(result.canvas.edges.filter((e) => e.fromNode === initial.nodes[0].id).length, 5);
    assert.equal(appendMissingNotesToCanvas(result.canvas, notes, 'right', '项目').addedCount, 0);
  });
  it('requires a decision for edited branches and never infers a foreign root', () => {
    const doc = buildProjectIdeasCanvas('Demo', ['Plan\n- Edit']);
    const notes = ['Plan\n- New'];
    assert.deepEqual(appendMissingNotesToCanvas(doc, notes).conflicts, ['Plan']);
    assert.equal(appendMissingNotesToCanvas(doc, notes, 'right', 'Demo', true).addedCount, 1);
    assert.equal(appendMissingNotesToCanvas(doc, notes, 'right', 'Other').missingRoot, true);
  });
  it('does not repair malformed documents by dropping their nodes', () => {
    for (const raw of [
      '[]',
      '{"nodes":{}}',
      '{"edges":null}',
      '{"nodes":[null]}',
      '{"edges":[{}]}',
      '{',
    ]) {
      assert.equal(parseCanvasDocument(raw), null);
    }
  });
});
