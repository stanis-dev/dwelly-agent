const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

const ownLines = (context, block) => {
    if (block?.type !== "BlockStatement" || !block.body.length) {
        return;
    }
    if (block.body[0].loc.start.line === block.loc.start.line || block.body.at(-1).loc.end.line === block.loc.end.line) {
        context.report({ node: block, message: "Put each statement of an if block on its own line, between the braces." });
    }
};

const exported = node => {
    for (let at = node; at.parent; at = at.parent) {
        if (at.parent.type === "ExportNamedDeclaration" || at.parent.type === "ExportDefaultDeclaration") {
            return true;
        }
    }
    return false;
};

const fileFunctions = context =>
    context.sourceCode.scopeManager.scopes
        .find(scope => scope.type === "module")
        .variables.flatMap(variable => {
            const def = variable.defs[0];
            if (def?.type === "FunctionName") {
                return [{ variable, fn: def.node, exported: exported(def.node) }];
            }
            return def?.type === "Variable" && FUNCTIONS.has(def.node.init?.type) ? [{ variable, fn: def.node.init, exported: exported(def.node) }] : [];
        });

const nameOf = fn => {
    if (fn.id) {
        return fn.id.name;
    }
    return fn.parent.type === "VariableDeclarator" && fn.parent.id.type === "Identifier" ? fn.parent.id.name : null;
};

const topLevel = declarator => declarator.type === "VariableDeclarator" && ["Program", "ExportNamedDeclaration"].includes(declarator.parent.parent?.type);

// A framework calls a file's default export, such as a Next page, so it stays.
const named = fn => fn.parent.type !== "ExportDefaultDeclaration" && (fn.type === "FunctionDeclaration" || topLevel(fn.parent));

const onlyStatement = fn => {
    if (fn.body.type !== "BlockStatement") {
        return fn.body;
    }
    if (fn.body.body.length !== 1) {
        return null;
    }
    const statement = fn.body.body[0];
    if (statement.type === "ReturnStatement") {
        return statement.argument;
    }
    return statement.type === "ExpressionStatement" ? statement.expression : null;
};

const moduleBinding = (context, fn, name) => {
    for (let scope = context.sourceCode.getScope(fn); scope; scope = scope.upper) {
        const def = scope.variables.find(candidate => candidate.name === name)?.defs[0];
        if (def) {
            return { scope, def };
        }
    }
    return null;
};

// A value the callers could write as well as the wrapper: a literal, a module's constant or import, or an array or object of those.
const fixed = (context, fn, node) => {
    if (node.type === "Literal" || (node.type === "TemplateLiteral" && !node.expressions.length)) {
        return true;
    }
    if (node.type === "MemberExpression") {
        return !node.computed && fixed(context, fn, node.object);
    }
    if (node.type === "ArrayExpression") {
        return node.elements.every(element => element && fixed(context, fn, element));
    }
    if (node.type === "ObjectExpression") {
        return node.properties.every(prop => prop.type === "Property" && !prop.computed && fixed(context, fn, prop.value));
    }
    if (node.type !== "Identifier") {
        return false;
    }
    const binding = moduleBinding(context, fn, node.name);
    if (!binding) {
        return node.name === "undefined";
    }
    const { scope, def } = binding;
    return scope.type === "module" && (def.type === "ImportBinding" || def.type === "FunctionName" || (def.type === "Variable" && def.parent.kind === "const"));
};

// The call takes the wrapper's params, each once and in any order, beside values its callers could write.
const forwards = (context, fn, args) => {
    const names = fn.params.map(param => {
        if (param.type === "RestElement") {
            return param.argument.type === "Identifier" ? "..." + param.argument.name : null;
        }
        return param.type === "Identifier" ? param.name : null;
    });
    const passed = args.map(arg => {
        if (arg.type === "SpreadElement" && arg.argument.type === "Identifier") {
            return names.includes("..." + arg.argument.name) ? "..." + arg.argument.name : null;
        }
        return arg.type === "Identifier" && names.includes(arg.name) ? arg.name : null;
    });
    const handed = passed.filter(name => name !== null);
    return (
        !names.includes(null) &&
        handed.length === names.length &&
        new Set(handed).size === names.length &&
        args.every((arg, i) => passed[i] !== null || fixed(context, fn, arg))
    );
};

// A wrapper over the file's own state, such as a Map it keeps, hides that state, so it stays.
const reachable = (context, fn, callee) => {
    if (callee.type === "CallExpression") {
        return false;
    }
    let root = callee;
    while (root.type === "MemberExpression") {
        root = root.object;
    }
    if (root.type !== "Identifier") {
        return false;
    }
    if (root === callee) {
        return true;
    }
    const binding = moduleBinding(context, fn, root.name);
    return !binding || binding.def.type !== "Variable" || FUNCTIONS.has(binding.def.node.init?.type) || exported(binding.def.node);
};

const optionalParam = context => ({
    "Program:exit"() {
        for (const { variable, fn, exported: isExported } of fileFunctions(context)) {
            const uses = variable.references.filter(ref => !ref.init).map(ref => ref.identifier.parent);
            const calls = uses.filter(use => use.type === "CallExpression" && use.callee.name === variable.name);
            const tags = uses.filter(use => use.type === "JSXOpeningElement");
            if (isExported || !uses.length || calls.length + tags.length !== uses.length) {
                continue;
            }
            const judge = (node, what, passes) => {
                if (passes.every(Boolean)) {
                    context.report({ node, message: `Every use of ${variable.name} passes ${what}: drop its ? or default and make it required.` });
                } else if (!passes.some(Boolean)) {
                    context.report({ node, message: `No use of ${variable.name} passes ${what}: write its value into the body and delete it.` });
                }
            };
            if (calls.length && !calls.some(call => call.arguments.some(arg => arg.type === "SpreadElement"))) {
                fn.params.forEach((param, i) => {
                    if (param.type === "AssignmentPattern" || param.optional) {
                        const what = (param.type === "AssignmentPattern" ? param.left : param).name ?? `parameter ${i + 1}`;
                        judge(
                            param,
                            what,
                            calls.map(call => call.arguments.length > i)
                        );
                    }
                });
            }
            const props = fn.params[0];
            if (!tags.length || tags.some(tag => tag.attributes.some(a => a.type === "JSXSpreadAttribute"))) {
                continue;
            }
            const optional = new Map();
            for (const prop of props?.type === "ObjectPattern" ? props.properties : []) {
                if (prop.type === "Property" && prop.value.type === "AssignmentPattern") {
                    optional.set(prop.key.name, prop);
                }
            }
            for (const member of props?.typeAnnotation?.typeAnnotation.members ?? []) {
                if (member.type === "TSPropertySignature" && member.optional && member.key.name !== "children") {
                    optional.set(member.key.name, member);
                }
            }
            for (const [name, node] of optional) {
                judge(
                    node,
                    `the ${name} prop`,
                    tags.map(tag => tag.attributes.some(a => a.name?.name === name))
                );
            }
        }
    },
});

const passthrough = context => {
    const check = fn => {
        const name = nameOf(fn);
        if (!name || !named(fn)) {
            return;
        }
        const body = onlyStatement(fn);
        const call = body?.type === "AwaitExpression" ? body.argument : body;
        if (call?.type === "CallExpression" && forwards(context, fn, call.arguments) && reachable(context, fn, call.callee)) {
            const callee = context.sourceCode.getText(call.callee);
            const extra = call.arguments.length > fn.params.length ? " and fixed values" : "";
            context.report({
                node: fn,
                message: `${name} only calls ${callee} with its own arguments${extra}: write that call where ${name} is called, and delete ${name}.`,
            });
        }
    };
    const alias = (node, name, target) =>
        context.report({ node, message: `${name} only renames ${target}: use ${target} where ${name} is used, and delete ${name}.` });
    return {
        FunctionDeclaration: check,
        FunctionExpression: check,
        ArrowFunctionExpression: check,
        VariableDeclarator(node) {
            if (topLevel(node) && node.id.type === "Identifier" && node.init?.type === "Identifier") {
                alias(node, node.id.name, node.init.name);
            }
        },
        TSTypeAliasDeclaration(node) {
            const type = node.typeAnnotation;
            if (type.type === "TSTypeReference" && !type.typeArguments && !node.typeParameters) {
                alias(node, node.id.name, context.sourceCode.getText(type));
            }
        },
    };
};

export default {
    meta: { name: "project" },
    rules: {
        "if-lines": {
            create: context => ({
                IfStatement: node => {
                    ownLines(context, node.consequent);
                    ownLines(context, node.alternate);
                },
            }),
        },
        "optional-param": { create: optionalParam },
        passthrough: { create: passthrough },
    },
};
