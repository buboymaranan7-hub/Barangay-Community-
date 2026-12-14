// Stack: Last In, First Out (LIFO). Used for undoing a user's latest deletion.
class Stack {
  constructor() {
    this.items = [];
  }
  push(value) {
    this.items.push(value);
  }
  pop() {
    return this.items.pop();
  }
  peek() {
    return this.items[this.items.length - 1];
  }
  isEmpty() {
    return this.items.length === 0;
  }
  size() {
    return this.items.length;
  }
}

// Queue: First In, First Out (FIFO). Used for admin approval requests.
// SQLite remains the durable persistence layer; this class models FIFO queue operations.
class Queue {
  constructor(items = []) {
    this.items = Array.isArray(items) ? [...items] : [];
  }
  enqueue(value) {
    this.items.push(value);
  }
  dequeue() {
    return this.items.shift();
  }
  front() {
    return this.items[0];
  }
  isEmpty() {
    return this.items.length === 0;
  }
  size() {
    return this.items.length;
  }
  toArray() {
    return [...this.items];
  }
}

// Singly linked list: used to organize comments belonging to one post.
class CommentNode {
  constructor(comment) {
    this.comment = comment;
    this.next = null;
  }
}

class LinkedList {
  constructor() {
    this.head = null;
    this.tail = null;
    this.length = 0;
  }
  append(comment) {
    const node = new CommentNode(comment);
    if (!this.head) {
      this.head = node;
      this.tail = node;
    } else {
      this.tail.next = node;
      this.tail = node;
    }
    this.length++;
  }
  toArray() {
    const result = [];
    let current = this.head;
    while (current) {
      result.push(current.comment);
      current = current.next;
    }
    return result;
  }
}

module.exports = { Stack, Queue, LinkedList };