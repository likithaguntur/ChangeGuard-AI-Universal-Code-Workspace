import { parentPort } from 'node:worker_threads';
import vm from 'node:vm';
import { parse } from 'java-parser';

/** Flatten CST tokens in source order. */
function collectTokens(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectTokens(item, out);
    return out;
  }
  if (typeof node.image === 'string' && typeof node.startOffset === 'number') {
    out.push(node);
    return out;
  }
  if (node.children) {
    for (const val of Object.values(node.children)) collectTokens(val, out);
  }
  return out;
}

function tokensToText(node) {
  const toks = collectTokens(node).sort((a, b) => a.startOffset - b.startOffset);
  return toks.map((t) => t.image).join(' ');
}

function emitVarDeclarators(varListNode) {
  const decls = varListNode.children.variableDeclarator || [];
  return decls
    .map((d) => {
      const name = d.children.variableDeclaratorId[0].children.Identifier[0].image;
      const initNode = d.children.variableInitializer?.[0];
      if (!initNode) return name;
      return `${name} = ${emitInitializer(initNode)}`;
    })
    .join(', ');
}

function emitInitializer(initNode) {
  if (initNode.children.arrayInitializer) {
    const items = initNode.children.arrayInitializer[0].children.variableInitializerList?.[0]?.children?.variableInitializer || [];
    return `[${items.map(emitInitializer).join(', ')}]`;
  }
  return emitExpression(initNode.children.expression[0]);
}

function emitArrayCreation(node) {
  const dim = node.children.arrayCreationExpressionWithoutInitializerSuffix?.[0]?.children?.dimExprs?.[0]?.children?.dimExpr?.[0]?.children?.expression?.[0];
  if (dim) return `new Array(${emitExpression(dim)}).fill(0)`;
  const init = node.children.arrayCreationExpressionWithInitializerSuffix?.[0]?.children?.arrayInitializer?.[0];
  if (init) {
    const items = init.children.variableInitializerList?.[0]?.children?.variableInitializer || [];
    return `[${items.map(emitInitializer).join(', ')}]`;
  }
  return '[]';
}

function emitPrimary(primaryNode) {
  const prefix = primaryNode.children.primaryPrefix?.[0];
  const suffixes = (primaryNode.children.primarySuffix || []).slice().sort((a, b) => {
    const ta = collectTokens(a)[0]?.startOffset ?? 0;
    const tb = collectTokens(b)[0]?.startOffset ?? 0;
    return ta - tb;
  });

  let base = '';
  if (prefix?.children?.literal) {
    const lit = prefix.children.literal[0];
    if (lit.children.Null) base = 'null';
    else if (lit.children.booleanLiteral) base = tokensToText(lit);
    else if (lit.children.CharLiteral) base = lit.children.CharLiteral[0].image;
    else if (lit.children.StringLiteral) base = lit.children.StringLiteral[0].image;
    else {
      // Strip Java numeric suffixes like 10L, 3.14f, 2.0d
      base = tokensToText(lit).replace(/[lLfFdD]$/, '');
    }
  } else if (prefix?.children?.fqnOrRefType) {
    base = tokensToText(prefix.children.fqnOrRefType[0]).replace(/\s*\.\s*/g, '.');
  } else if (prefix?.children?.parenthesisExpression) {
    base = `(${emitExpression(prefix.children.parenthesisExpression[0].children.expression[0])})`;
  } else if (prefix?.children?.newExpression) {
    const ne = prefix.children.newExpression[0];
    if (ne.children.arrayCreationExpression) {
      base = emitArrayCreation(ne.children.arrayCreationExpression[0]);
    } else {
      throw new Error(`Unsupported Java instantiation: ${tokensToText(ne)}`);
    }
  } else if (prefix?.children?.This) {
    base = 'this';
  } else if (prefix) {
    base = tokensToText(prefix);
  }

  for (const s of suffixes) {
    if (s.children.Dot) {
      const id = s.children.Identifier?.[0]?.image;
      if (id) base += `.${id}`;
    } else if (s.children.arrayAccessSuffix) {
      const idx = emitExpression(s.children.arrayAccessSuffix[0].children.expression[0]);
      base += `[${idx}]`;
    } else if (s.children.methodInvocationSuffix) {
      const args = (s.children.methodInvocationSuffix[0].children.argumentList?.[0]?.children?.expression || []).map(emitExpression);
      if (base === 'System.out.println') {
        base = `__println(${args.join(', ')})`;
      } else if (base === 'System.out.print') {
        base = `__print(${args.join(', ')})`;
      } else if (base === 'System.out.printf') {
        base = `__printf(${args.join(', ')})`;
      } else if (base === 'Integer.parseInt') {
        base = `parseInt(${args.join(', ')})`;
      } else if (base === 'Double.parseDouble' || base === 'Float.parseFloat') {
        base = `parseFloat(${args.join(', ')})`;
      } else if (base === 'String.valueOf') {
        base = `String(${args.join(', ')})`;
      } else if (base === 'Arrays.toString') {
        base = `__arraysToString(${args.join(', ')})`;
      } else if (base.endsWith('.equals') && args.length === 1) {
        const recv = base.slice(0, -'.equals'.length);
        base = `(${recv} === ${args[0]})`;
      } else if (base.endsWith('.length') && args.length === 0) {
        const recv = base.slice(0, -'.length'.length);
        base = `${recv}.length`;
      } else if (base.endsWith('.toUpperCase') && args.length === 0) {
        base = `${base}(${args.join(', ')})`;
      } else if (base.endsWith('.toLowerCase') && args.length === 0) {
        base = `${base}(${args.join(', ')})`;
      } else {
        base += `(${args.join(', ')})`;
      }
    }
  }

  return base;
}

function emitUnary(node) {
  if (node.children.castExpression) {
    const ce = node.children.castExpression[0];
    if (ce.children.primitiveCastExpression) {
      const pce = ce.children.primitiveCastExpression[0];
      const primType = tokensToText(pce.children.primitiveType[0]);
      const inner = emitUnary(pce.children.unaryExpression[0]);
      if (['int', 'long', 'short', 'byte'].includes(primType)) return `Math.trunc(${inner})`;
      if (['double', 'float'].includes(primType)) return `Number(${inner})`;
      return inner;
    }
    if (ce.children.referenceTypeCastExpression) {
      return emitUnary(ce.children.referenceTypeCastExpression[0].children.unaryExpressionNotPlusMinus[0]);
    }
  }
  const tokens = collectTokens(node).sort((a, b) => a.startOffset - b.startOffset);
  const preOps = [];
  const postOps = [];
  const primNode = node.children.primary?.[0];
  if (!primNode && node.children.unaryExpression?.[0]) {
    const firstTok = tokens[0]?.image || '';
    if (['+', '-', '!', '~', '++', '--'].includes(firstTok)) {
      return `${firstTok}(${emitUnary(node.children.unaryExpression[0])})`;
    }
  }
  if (primNode) {
    const primToks = collectTokens(primNode).sort((a, b) => a.startOffset - b.startOffset);
    const primStart = primToks[0]?.startOffset ?? 0;
    const primEnd = primToks[primToks.length - 1]?.endOffset ?? primStart;
    for (const t of tokens) {
      if (t.startOffset < primStart) preOps.push(t.image);
      else if (t.startOffset > primEnd) postOps.push(t.image);
    }
    return `${preOps.join('')}${emitPrimary(primNode)}${postOps.join('')}`;
  }
  return tokensToText(node);
}

function emitBinary(node) {
  if (node.children.BinaryOperator || node.children.AssignmentOperator) {
    const parts = [];
    const items = [
      ...(node.children.unaryExpression || []).map((n) => ({ pos: collectTokens(n)[0]?.startOffset ?? 0, text: emitUnary(n) })),
      ...(node.children.BinaryOperator || []).map((t) => ({ pos: t.startOffset, text: t.image })),
      ...(node.children.AssignmentOperator || []).map((t) => ({ pos: t.startOffset, text: t.image })),
      ...(node.children.expression || []).map((n) => ({ pos: collectTokens(n)[0]?.startOffset ?? 0, text: emitExpression(n) }))
    ].sort((a, b) => a.pos - b.pos);
    for (const item of items) parts.push(item.text);
    return parts.join(' ');
  }
  if (node.children.unaryExpression) return emitUnary(node.children.unaryExpression[0]);
  return tokensToText(node);
}

function emitConditional(node) {
  if (node.children.QuestionMark) {
    const cond = emitBinary(node.children.binaryExpression[0]);
    const tExpr = emitExpression(node.children.expression[0]);
    const fExpr = emitConditional(node.children.conditionalExpression[0]);
    return `(${cond} ? ${tExpr} : ${fExpr})`;
  }
  return emitBinary(node.children.binaryExpression[0]);
}

function emitExpression(exprNode) {
  if (exprNode.children.conditionalExpression) {
    return emitConditional(exprNode.children.conditionalExpression[0]);
  }
  if (exprNode.children.lambdaExpression) {
    throw new Error('Java lambda expressions require a local JDK (javac/java).');
  }
  return tokensToText(exprNode);
}

function emitBlock(blockNode) {
  const stmts = blockNode.children.blockStatements?.[0]?.children?.blockStatement || [];
  return `{\n${stmts.map(emitBlockStatement).join('\n')}\n}`;
}

function emitBlockStatement(bs) {
  if (bs.children.localVariableDeclarationStatement) {
    const decl = bs.children.localVariableDeclarationStatement[0].children.localVariableDeclaration[0];
    return `let ${emitVarDeclarators(decl.children.variableDeclaratorList[0])};`;
  }
  if (bs.children.statement) {
    return emitStatement(bs.children.statement[0]);
  }
  return '';
}

function emitStatement(stmt) {
  if (stmt.children.statementWithoutTrailingSubstatement) {
    const s = stmt.children.statementWithoutTrailingSubstatement[0].children;
    if (s.block) return emitBlock(s.block[0]);
    if (s.emptyStatement) return ';';
    if (s.expressionStatement) {
      return `${emitExpression(s.expressionStatement[0].children.statementExpression[0].children.expression[0])};`;
    }
    if (s.returnStatement) {
      const expr = s.returnStatement[0].children.expression?.[0];
      return expr ? `return ${emitExpression(expr)};` : 'return;';
    }
    if (s.breakStatement) return 'break;';
    if (s.continueStatement) return 'continue;';
    if (s.throwStatement) {
      return `throw new Error(String(${emitExpression(s.throwStatement[0].children.expression[0])}));`;
    }
  }
  if (stmt.children.ifStatement) {
    const ifs = stmt.children.ifStatement[0].children;
    const cond = emitExpression(ifs.expression[0]);
    const thenBranch = emitStatement(ifs.statement[0]);
    const elseBranch = ifs.statement[1] ? ` else ${emitStatement(ifs.statement[1])}` : '';
    return `if (${cond}) ${thenBranch}${elseBranch}`;
  }
  if (stmt.children.whileStatement) {
    const ws = stmt.children.whileStatement[0].children;
    return `while (${emitExpression(ws.expression[0])}) ${emitStatement(ws.statement[0])}`;
  }
  if (stmt.children.doStatement) {
    const ds = stmt.children.doStatement[0].children;
    return `do ${emitStatement(ds.statement[0])} while (${emitExpression(ds.expression[0])});`;
  }
  if (stmt.children.forStatement) {
    const fs = stmt.children.forStatement[0].children;
    if (fs.basicForStatement) {
      const bf = fs.basicForStatement[0].children;
      let init = '';
      if (bf.forInit?.[0]) {
        const fi = bf.forInit[0].children;
        if (fi.localVariableDeclaration) {
          init = `let ${emitVarDeclarators(fi.localVariableDeclaration[0].children.variableDeclaratorList[0])}`;
        } else if (fi.statementExpressionList) {
          init = (fi.statementExpressionList[0].children.statementExpression || [])
            .map((se) => emitExpression(se.children.expression[0]))
            .join(', ');
        }
      }
      const cond = bf.expression?.[0] ? emitExpression(bf.expression[0]) : '';
      const upd = bf.forUpdate?.[0]?.children?.statementExpressionList?.[0]?.children?.statementExpression
        ? bf.forUpdate[0].children.statementExpressionList[0].children.statementExpression
            .map((se) => emitExpression(se.children.expression[0]))
            .join(', ')
        : '';
      return `for (${init}; ${cond}; ${upd}) ${emitStatement(bf.statement[0])}`;
    }
    if (fs.enhancedForStatement) {
      const ef = fs.enhancedForStatement[0].children;
      const decl = ef.localVariableDeclaration[0].children.variableDeclaratorList[0].children.variableDeclarator[0];
      const varName = decl.children.variableDeclaratorId[0].children.Identifier[0].image;
      const iter = emitExpression(ef.expression[0]);
      return `for (let ${varName} of ${iter}) ${emitStatement(ef.statement[0])}`;
    }
  }
  throw new Error(`Unsupported Java statement: ${tokensToText(stmt).slice(0, 60)}`);
}

function transpileJava(source) {
  const cst = parse(source);
  const cu = cst.children.ordinaryCompilationUnit[0].children;
  const typeDecls = cu.typeDeclaration || [];
  const parts = [];
  let mainName = null;

  for (const td of typeDecls) {
    const ncd = td.children.classDeclaration?.[0]?.children?.normalClassDeclaration?.[0];
    if (!ncd) continue;
    const bodyDecls = ncd.children.classBody[0].children.classBodyDeclaration || [];
    for (const bd of bodyDecls) {
      const member = bd.children.classMemberDeclaration?.[0]?.children;
      if (!member) continue;
      if (member.fieldDeclaration) {
        parts.push(`let ${emitVarDeclarators(member.fieldDeclaration[0].children.variableDeclaratorList[0])};`);
      } else if (member.methodDeclaration) {
        const md = member.methodDeclaration[0].children;
        const declarator = md.methodHeader[0].children.methodDeclarator[0].children;
        const name = declarator.Identifier[0].image;
        const params = (declarator.formalParameterList?.[0]?.children?.formalParameter || []).map((p) => {
          if (p.children.variableParaRegularParameter) {
            return p.children.variableParaRegularParameter[0].children.variableDeclaratorId[0].children.Identifier[0].image;
          }
          return p.children.lastFormalParameter[0].children.variableParaRegularParameter[0].children.variableDeclaratorId[0].children.Identifier[0].image;
        });
        const body = md.methodBody[0].children.block?.[0];
        if (!body) continue;
        if (name === 'main') mainName = 'main';
        parts.push(`function ${name}(${params.join(', ')}) ${emitBlock(body)}`);
      }
    }
  }

  if (!mainName) {
    throw new Error('No main(String[] args) method found.');
  }
  parts.push('main([]);');
  return parts.join('\n');
}

parentPort?.on('message', ({ id, source }) => {
  let stdout = '';
  try {
    const jsCode = transpileJava(source);
    const sandbox = {
      Math,
      String,
      Number,
      Boolean,
      Array,
      parseInt,
      parseFloat,
      __println: (...args) => { stdout += `${args.map((a) => (a === null ? 'null' : String(a))).join(' ')}\n`; },
      __print: (...args) => { stdout += args.map((a) => (a === null ? 'null' : String(a))).join(' '); },
      __printf: (fmt, ...args) => {
        let i = 0;
        const formatted = String(fmt).replace(/%(?:\.\d+)?[dfs%]/g, (spec) => {
          if (spec === '%%') return '%';
          const val = args[i++];
          if (spec.endsWith('d')) return String(Math.trunc(Number(val)));
          if (spec.endsWith('f')) {
            const m = spec.match(/\.(\d+)f$/);
            return Number(val).toFixed(m ? Number(m[1]) : 6);
          }
          return String(val ?? '');
        });
        stdout += formatted;
      },
      __arraysToString: (arr) => (Array.isArray(arr) ? `[${arr.join(', ')}]` : String(arr))
    };

    vm.runInNewContext(jsCode, sandbox, { timeout: 5000 });
    parentPort?.postMessage({
      id,
      status: 'success',
      stdout: stdout.trimEnd() || 'Program finished with no output.',
      stderr: ''
    });
  } catch (err) {
    parentPort?.postMessage({
      id,
      status: 'error',
      stdout: stdout.trimEnd(),
      stderr: err?.message || String(err)
    });
  }
});
