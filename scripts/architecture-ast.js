import ts from 'typescript';

/** Collect statically resolvable module references, including re-exports and lazy imports. */
export function moduleSpecifiers(ast) {
  const specs = [];
  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier
      && ts.isStringLiteral(node.moduleSpecifier)) specs.push(node.moduleSpecifier.text);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
      && node.arguments.length && (ts.isStringLiteral(node.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(node.arguments[0]))) {
      specs.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return [...new Set(specs)];
}

/** Inspect code tokens rather than comments or unrelated string literals. */
export function usesBrowserStorage(ast) {
  let found = false;
  function visit(node) {
    if (ts.isIdentifier(node) && (node.text === 'localStorage' || node.text === 'sessionStorage')) found = true;
    if (ts.isElementAccessExpression(node) && ts.isStringLiteral(node.argumentExpression)
      && ['localStorage', 'sessionStorage'].includes(node.argumentExpression.text)) found = true;
    if (!found) ts.forEachChild(node, visit);
  }
  visit(ast);
  return found;
}

// Eski şablonlar dönüştürüldükçe ilgili istisnayı da kaldır.
const legacyEvents = {
  'src/features/classroom/multi-room-overview.ts': ['onclick:event.stopPropagation'],
  'src/features/english/vocabulary.js': ['onclick:showVocabBubble'],
  'src/features/search/search.js': ['onclick:loadSingleSearchQuestion'],
  'src/features/subjects/dropdown.ts': ['onclick:handleDropdownItemSelect'],
  'src/features/subjects/exam-mode.ts': ['onchange:toggleExamCourseSelection'],
  'src/features/subjects/subject-rows.ts': [
    'onclick:toggleCourseLevel', 'onclick:toggleSubjectDropdown', 'onclick:removeSubjectRow',
  ],
};

export function unexpectedEvents(file, html) {
  const allowed = new Set(legacyEvents[file]);
  const unexpected = [];
  for (const [, event, handler] of html.matchAll(/\s(on[a-z]+)\s*=\s*["']?\s*([\w$.]*)/gi)) {
    const key = event.toLowerCase() + ':' + handler;
    if (!allowed.delete(key)) unexpected.push(key);
  }
  return unexpected;
}

export function reviewSource(ast) {
  const markup = [];
  const warnings = [];
  function warn(node, message) {
    const line = ast.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    warnings.push(line + ' ' + message);
  }
  function visit(node, depth) {
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) markup.push(node.text);
    if (ts.isConditionalExpression(node) && ts.isConditionalExpression(node.parent)) {
      warn(node, 'İç içe ternary');
    }
    if (ts.isCatchClause(node) && /^\{\s*\}$/.test(node.block.getText())) {
      warn(node, 'Açıklamasız boş catch');
    }
    if (ts.isFunctionLike(node)) depth = 0;
    if (ts.isIfStatement(node) && node.parent.elseStatement !== node) {
      depth++;
      if (depth === 4) warn(node, 'Dört katmanlı koşul');
    }
    ts.forEachChild(node, child => visit(child, depth));
  }
  visit(ast, 0);
  return { markup: markup.join('\n'), warnings };
}
